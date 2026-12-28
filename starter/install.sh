#!/bin/sh
# Puts the camera program on a Raspberry Pi as a user service, or takes it off again. Run it from your own machine.
#   starter/install.sh pi@raspberrypi.local [camera.py's options]
#   starter/install.sh pi@raspberrypi.local --remove
# It touches ~/pi5-camera and the user service pi5-camera there, nothing else, and needs no sudo.
set -eu
[ $# -ge 1 ] || { sed -n '2,5s/^# *//p' "$0" >&2; exit 2; }
host=$1
shift
case $host in -*) echo "The first argument is the Raspberry Pi's SSH host." >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)

if [ "${1:-}" = --remove ]; then
  ssh -- "$host" 'systemctl --user disable --now pi5-camera 2>/dev/null
    rm -f ~/.config/systemd/user/pi5-camera.service ~/pi5-camera/camera.env ~/pi5-camera/camera.py \
      ~/pi5-camera/models.py ~/pi5-camera/scdepthv3.hef; rm -rf ~/pi5-camera/__pycache__
    rmdir ~/pi5-camera 2>/dev/null; systemctl --user daemon-reload'
  echo "Removed from $host."
  exit
fi

case "$*" in *[!A-Za-z0-9\ ,./_~=-]*) echo "An option holds a character this script doesn't pass on." >&2; exit 2 ;; esac
ssh -- "$host" 'mkdir -p ~/pi5-camera ~/.config/systemd/user'
scp -q "$here/camera.py" "$host:pi5-camera/camera.py"
scp -q "$here/models.py" "$host:pi5-camera/models.py"
case "$*" in *--pretend*) ;; *depth*)
  # The one model the hailo-models package lacks: 12 MB from Hailo's model zoo, for the HailoRT installed there.
  ssh -- "$host" 'cd ~/pi5-camera && [ -s scdepthv3.hef ] || {
    version=$(hailortcli --version | sed -n "s/.*version \([0-9.]*\).*/\1/p")
    curl -fsSL -o scdepthv3.hef.part \
      "https://hailo-model-zoo.s3.eu-west-2.amazonaws.com/ModelZoo/Compiled/v$version/hailo10h/scdepthv3.hef" &&
      mv scdepthv3.hef.part scdepthv3.hef; }' ;;
esac
scp -q "$here/pi5-camera.service" "$host:.config/systemd/user/pi5-camera.service"
echo "CAMERA_OPTIONS=$*" | ssh -- "$host" 'cat > ~/pi5-camera/camera.env
  systemctl --user daemon-reload && systemctl --user enable pi5-camera && systemctl --user restart pi5-camera'
sleep 3
ssh -- "$host" 'systemctl --user is-active pi5-camera; journalctl --user-unit pi5-camera -n 3 -o cat -q --no-pager | cut -c1-160'
echo "It stops when nobody is logged in there, unless you let it stay: ssh $host 'sudo loginctl enable-linger \$USER'"
