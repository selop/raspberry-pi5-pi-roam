#!/bin/sh
# Puts the voice assistant's face on a Raspberry Pi's display as a user service, or takes it off again. Run it from your own machine.
#   starter/install-face.sh pi@raspberrypi.local [face.py's options]
#   starter/install-face.sh pi@raspberrypi.local --remove
# It touches ~/pi5-face and the user service pi5-face there, nothing else, and needs no sudo.
set -eu
[ $# -ge 1 ] || { sed -n '2,5s/^# *//p' "$0" >&2; exit 2; }
host=$1
shift
case $host in -*) echo "The first argument is the Raspberry Pi's SSH host." >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)

if [ "${1:-}" = --remove ]; then
  ssh -- "$host" 'systemctl --user disable --now pi5-face 2>/dev/null
    rm -f ~/.config/systemd/user/pi5-face.service; rm -rf ~/pi5-face; systemctl --user daemon-reload'
  echo "Removed from $host."
  exit
fi

case "$*" in *[!A-Za-z0-9\ =-]*) echo "An option holds a character this script doesn't pass on." >&2; exit 2 ;; esac
ssh -- "$host" '[ -S "/run/user/$(id -u)/wayland-0" ] || {
    echo "No desktop is running there: the face needs Raspberry Pi OS with desktop, signed in by itself (raspi-config)." >&2; exit 1; }
  /usr/bin/python3 -c "import gi, cairo; gi.require_version(\"Gtk\", \"3.0\"); gi.require_foreign(\"cairo\")" 2>/dev/null || {
    echo "It needs GTK for Python: sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0" >&2; exit 1; }
  mkdir -p ~/pi5-face ~/.config/systemd/user'
scp -q "$here/face.py" "$host:pi5-face/face.py"
scp -q "$here/pi5-face.service" "$host:.config/systemd/user/pi5-face.service"
echo "FACE_OPTIONS=$*" | ssh -- "$host" 'cat > ~/pi5-face/face.env
  systemctl --user daemon-reload && systemctl --user enable pi5-face && systemctl --user restart pi5-face
  sleep 3
  systemctl --user is-active -q pi5-face && { echo "It is on. Tap it to talk; hold a finger on it for three seconds to close it."; exit; }
  echo "It did not start. The last it said:" >&2; journalctl --user -u pi5-face -n 5 -o cat --no-pager >&2; exit 1'
