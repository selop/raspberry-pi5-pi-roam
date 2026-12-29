#!/bin/sh
# What a Raspberry Pi has, one `key value` per line. Reads only: it installs, starts and changes nothing.
# Run it from your own machine: ssh pi@raspberrypi.local sh -s < starter/detect.sh
export LC_ALL=C PATH="$PATH:/usr/sbin:/sbin"
say() { [ -n "$2" ] && echo "$1 $2"; }
first() { head -1 | cut -c1-200; }

say model "$(tr -d '\0' 2>/dev/null </proc/device-tree/model)"
say os "$(. /etc/os-release 2>/dev/null; echo "$PRETTY_NAME")"
say kernel "$(uname -r) $(uname -m)"
say memory "$(awk '/^MemTotal/ { printf "%.0f GB", $2 / 1000000 }' /proc/meminfo)"
say disk_free "$(df -h --output=avail / 2>/dev/null | tail -1 | tr -d ' ')"
say throttled "$(vcgencmd get_throttled 2>/dev/null | cut -d= -f2)"
say supply "$(vcgencmd pmic_read_adc EXT5V_V 2>/dev/null | sed 's/.*=//')"

# The way to the Hailo chip, step by step (1e60 is Hailo's PCI vendor id).
# A HAT+ made to stack with others is in a folder of its own (hat_type1).
say hat "$(cat /proc/device-tree/hat*/product 2>/dev/null | tr '\0' ';' | sed 's/;$//; s/;/; /g')"
for pci in /sys/bus/pci/devices/*; do
  [ "$(cat "$pci/vendor" 2>/dev/null)" = 0x1e60 ] || continue
  say hailo_link "$(cat "$pci/current_link_speed") x$(cat "$pci/current_link_width")"
done
for module in /sys/module/hailo*; do [ -e "$module" ] && say hailo_driver "$(basename "$module")"; done
device=$(ls /dev/hailo[0-9]* /dev/h1x-[0-9]* 2>/dev/null | first)
say hailo_device "$device"
if [ -n "$device" ]; then
  holders=$(fuser "$device" 2>/dev/null)
  for pid in $holders; do say hailo_user "$(ps -o args= -p "$pid" | first)"; done
  say hailo_chip "$(timeout 8 hailortcli fw-control identify 2>/dev/null | sed -n 's/.*Device Architecture: *//p' | first)"
fi
say hailort "$(hailortcli --version 2>/dev/null | first)"
say hailo_python "$(/usr/bin/python3 -c 'import hailo_platform; print(hailo_platform.__version__)' 2>/dev/null | first)"
for hef in /usr/share/hailo-models/yolo*_h10.hef "$HOME"/.local/share/*/*VL*.hef; do [ -e "$hef" ] && say model_file "$hef"; done

# Camera, sound, screen.
tool=$(command -v rpicam-hello || command -v libcamera-hello)
[ -n "$tool" ] && timeout 10 "$tool" --list-cameras 2>&1 | sed -n 's/^\([0-9]* : [^ ]* \[[^]]*\]\).*/camera \1/p'
/usr/bin/python3 -c 'import picamera2, cv2' 2>/dev/null && echo "picamera2 yes"
for video in /dev/media*; do [ -e "$video" ] && fuser "$video" 2>/dev/null; done | tr ' ' '\n' | sort -u |
  while read -r pid; do [ -n "$pid" ] && say camera_user "$(ps -o args= -p "$pid" | first)"; done
arecord -l 2>/dev/null | sed -n 's/^card [0-9]*: [^[]*\[\([^]]*\)\].*/microphone \1/p' | sort -u
aplay -l 2>/dev/null | sed -n 's/^card [0-9]*: [^[]*\[\([^]]*\)\].*/speaker \1/p' | sort -u
# Where sound goes now: a Bluetooth speaker is no card, and an HDMI card may have nothing on it.
say sound_output "$(timeout 3 wpctl inspect @DEFAULT_AUDIO_SINK@ 2>/dev/null | sed -n 's/.*node\.description = "\(.*\)"/\1/p' | first)"
for screen in /sys/class/drm/card*-*/status; do
  [ "$(cat "$screen" 2>/dev/null)" = connected ] && say display "$(basename "$(dirname "$screen")" | sed 's/^card[0-9]*-//')"
done

# This repository's own programs, if they are there already: how they are, and their options.
for program in camera assistant face; do
  options=$HOME/pi5-$program/$program.env
  [ -f "$options" ] && say "starter_$program" "$(systemctl --user is-active "pi5-$program" 2>/dev/null) $(sed -n 's/^[A-Z]*_OPTIONS=//p' "$options")"
done

# The person's own services: units with a file in their folders, not the system's.
for unit in "$HOME"/.config/systemd/user/*.service; do
  [ -e "$unit" ] && name=$(basename "$unit" .service) && say user_service "$name $(systemctl --user is-active "$name" 2>/dev/null)"
done
for unit in /etc/systemd/system/*.service; do
  [ -f "$unit" ] && [ ! -L "$unit" ] && name=$(basename "$unit" .service) &&
    say system_service "$name $(systemctl is-active "$name" 2>/dev/null)"
done
case " $(id -nG) " in *" adm "* | *" systemd-journal "*) echo "system_logs yes" ;; esac
sudo -n true 2>/dev/null && echo "sudo_without_password yes"
echo "detected yes"
