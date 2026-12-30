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
    # What stood aside for it gets the chip back.
    [ -f ~/pi5-camera/stood-aside ] && while read -r scope unit; do
      if [ "$scope" = user ]; then systemctl --user start "$unit"; else sudo -n systemctl start "$unit"; fi </dev/null
    done <~/pi5-camera/stood-aside
    rm -f ~/.config/systemd/user/pi5-camera.service ~/pi5-camera/camera.env ~/pi5-camera/camera.py \
      ~/pi5-camera/models.py ~/pi5-camera/scdepthv3.hef ~/pi5-camera/switch.lock \
      ~/pi5-camera/stood-aside ~/pi5-camera/asking ~/pi5-camera/held; rm -rf ~/pi5-camera/__pycache__ ~/pi5-camera/hailort.log "/run/user/$(id -u)/pi5-camera.live"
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
  # Not at the next start where a service that stood aside for it starts then: only one can have the chip.
  next=enable
  [ -f ~/pi5-camera/stood-aside ] && while read -r scope unit; do
    systemctl "--$scope" --quiet is-enabled "$unit" </dev/null >/dev/null 2>&1 && next=disable
  done <~/pi5-camera/stood-aside
  systemctl --user daemon-reload && systemctl --user $next pi5-camera && systemctl --user restart pi5-camera'
echo "Waiting for its first result (loading the models takes a while) …"
ssh -- "$host" 'since=$(systemctl --user show pi5-camera -p InvocationID --value)
  said() { journalctl --user _SYSTEMD_INVOCATION_ID="$since" -o cat -q --no-pager 2>/dev/null; }
  for _ in $(seq 60); do
    if said | grep -qE "^\[SEES\] \{\"kind\":\"(boxes|poses|masks|depth)\""; then echo "It sees."; exit 0; fi
    [ "$(systemctl --user show pi5-camera -p InvocationID --value)" = "$since" ] &&
      systemctl --user is-active -q pi5-camera || break
    sleep 2
  done
  echo "It has no result yet. The last it said:" >&2; said | grep -v "^\[SEES\]" | tail -5 | cut -c1-300 >&2; exit 1'
echo "It stops when nobody is logged in there, unless you let it stay: ssh $host 'sudo loginctl enable-linger \$USER'"
