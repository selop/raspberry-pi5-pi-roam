// The script a watched Pi runs under `sh -s`: nothing is installed there. Pure text, so a test can read it.
import { CHIP_READER, HOLDERS } from "./camera-program.ts";
import type { ServiceName } from "./contract.ts";

/** Seconds between two samples. */
export const EVERY_S = 5;

/**
 * The Hailo chip's load, memory and temperature, again and again into a file: one small Python that stays, since starting it for each
 * sample costs more than asking. It lets the chip go after each look, so it is never in anybody's way. The load jumps from look to look: it
 * is the mean of the last few. An older chip or HailoRT that can't tell ends it.
 */
const CHIP_READER_PY = `
import os, sys, time
from hailo_platform import Device
loads, wrong = [], 0
while wrong < 5:
    try:
        device = Device()
        try:
            stats, heat = device.control.query_performance_stats(), device.control.get_chip_temperature()
        finally:
            device.release()
        loads = (loads + [stats.nnc_utilization])[-3:]
        with open(sys.argv[1] + ".new", "w") as file:
            print(round(sum(loads) / len(loads), 1), stats.ram_size_used, stats.ram_size_total, round(heat.ts0_temperature, 1), file=file)
        os.replace(sys.argv[1] + ".new", sys.argv[1])
        wrong = 0
    except Exception:
        wrong += 1
    time.sleep(${EVERY_S / 3})
`;

/** `name` in single quotes for a shell (the contract's pattern allows none in it; this holds without it too). */
export const quoted = (name: string) => `'${name.replaceAll("'", "'\\''")}'`;

/** `journalctl`'s arguments for the services' lines, as `logLine` reads them. */
const journalOf = (services: readonly ServiceName[]) =>
	[
		...services.map(({ name, user }) => `${user ? "--user-unit" : "--unit"} ${quoted(name)}`),
		// Without --all a message over 4096 bytes, as a record of many outlines is, comes as null.
		"--all -o json --output-fields=MESSAGE,_SYSTEMD_USER_UNIT,_SYSTEMD_UNIT -q --no-pager",
	].join(" ");

/** The command printing the services' newest `limit` lines that start with `prefix`. */
export function historyCommand(services: readonly ServiceName[], prefix: string, limit: number): string {
	const pattern = `^${prefix.replace(/[^A-Za-z0-9 ]/g, "\\$&")}`;
	// journalctl answers 1 for no match, which is no failure.
	return `journalctl ${journalOf(services)} -n ${limit} --case-sensitive=true -g ${quoted(pattern)} || [ $? -eq 1 ]`;
}

/**
 * A sample every 5 s between `@@begin <epoch>` and `@@end`, one `key value` per line. Beside it `journalctl -f` prints
 * each log line of the services as `log <json>` the moment it is written (the last 200 on connect),
 * and `tail` each line of a camera program's live file as `live <line>`. The braces make sh
 * read the whole script before it runs. `proc <pid> <percent> <comm>`: the top 5 by CPU since the sample before, from
 * the ticks in /proc/<pid>/stat, in percent of one core, as top shows it.
 */
export function probeScript(services: readonly ServiceName[]): string {
	const journal =
		services.length === 0
			? ""
			: `journalctl ${journalOf(services)} -n 200 -f 2>/dev/null | sed -u 's/^/log /' &
# What changes many times a second stays out of the journal: a file in memory, there while its program runs.
tail -n 0 -F "/run/user/$(id -u)/pi5-camera.live" 2>/dev/null | sed -u 's/^/live /' &`;
	const shown = services.map(({ name, user }) => `  unit ${user ? "user" : "system"} ${quoted(name)}`).join("\n");
	return `{
exec </dev/null
export LC_ALL=C
ticks=$(mktemp)
${journal}
# sshd gives this shell a session of its own: kill 0 ends the log follower with it. Without a tty a dropped connection
# brings no SIGHUP, so the shell dies of SIGPIPE at its next echo; the trap covers that too.
trap 'trap - EXIT HUP INT TERM PIPE; rm -f "$ticks" "$ticks.new" "$ticks.chip" "$ticks.chip.new"; kill 0 2>/dev/null' EXIT HUP INT TERM PIPE
unit() {
  scope=; [ "$1" = user ] && scope=--user
  props="-p LoadState -p ActiveState -p NRestarts -p ActiveEnterTimestamp"
  # --timestamp=unix needs systemd 248; an older one tells the state without the time.
  shown=$(systemctl $scope show "$2" $props --timestamp=unix 2>/dev/null) || shown=$(systemctl $scope show "$2" $props 2>/dev/null)
  echo "unit $1 $2 $(echo "$shown" | tr '\\n' '\\t')"
}
# The camera tool names each camera and its size, but starting it every 5 s is too much: only when the kernel's own list
# of video devices changed, and once more after a while, since a camera comes up some seconds after the start.
cameras() {
  seen=$(cat /sys/class/video4linux/*/name 2>/dev/null | cksum)
  if [ "$seen" != "$video" ] || [ "$asked" -ge 12 ]; then
    video=$seen
    asked=0
    tool=$(command -v rpicam-hello || command -v libcamera-hello) || { found=; return; }
    found=$(echo "cameras yes"; timeout 10 "$tool" --list-cameras 2>/dev/null | sed -n 's/^\\([0-9][0-9]* : .*\\)/camera \\1/p')
  fi
  asked=$((asked + 1))
  [ -n "$found" ] || return
  echo "$found"
  for pid in $(fuser /dev/media* /dev/video* 2>/dev/null); do echo "camerauser $(ps -o args= -p "$pid" | cut -c1-200)"; done
}
# A Hailo chip on the PCIe bus (1e60 is Hailo's vendor id), or its driver's device file; no program started for it.
hailo() {
  for file in /dev/hailo[0-9]* /dev/h1x-[0-9]* /sys/bus/pci/devices/*/vendor; do
    [ -e "$file" ] || continue
    case "$file" in /sys/*) read -r vendor <"$file" && [ "$vendor" = 0x1e60 ] || continue ;; esac
    echo "hailo yes"
    return
  done
  echo "hailo no"
}
# What the chip says of itself, while the reader that asks it runs.
chip() { [ -n "$reader" ] && kill -0 "$reader" 2>/dev/null && [ -s "$ticks.chip" ] && echo "chip $(cat "$ticks.chip")"; }
# The device the default route goes through, its bytes a second since the sample before, and a Wi-Fi's signal.
network() {
  dev=$(ip route show default 2>/dev/null | sed -n 's/.*dev \\([^ ]*\\).*/\\1/p' | head -1)
  [ -n "$dev" ] && [ -r "/sys/class/net/$dev/statistics/rx_bytes" ] || return
  passed="$dev $(cat "/sys/class/net/$dev/statistics/rx_bytes" "/sys/class/net/$dev/statistics/tx_bytes" | tr '\\n' ' ')$(cut -d' ' -f1 /proc/uptime)"
  signal=$(awk -v dev="$dev:" '$1 == dev { print int($4) }' /proc/net/wireless 2>/dev/null)
  echo "net $(echo "$passed $before" | awk '{ if (NF == 8 && $1 == $5 && $4 > $8 && $2 >= $6 && $3 >= $7)
    printf "%s %d %d", $1, ($2 - $6) / ($4 - $8), ($3 - $7) / ($4 - $8); else printf "%s - -", $1 }') \${signal:--}"
  before=$passed
}
# A HAT+ made to stack with others is in a folder of its own (hat_type1).
# The USB sound devices one can record from, as the kernel names them, and whether a program is recording.
microphones() {
  [ -r /proc/asound/cards ] || return
  echo "microphones yes"
  for card in /proc/asound/card[0-9]*; do
    [ -e "$card/usbid" ] && [ -d "$card/pcm0c" ] || continue
    live=quiet
    grep -qs RUNNING "$card"/pcm*c/sub*/status && live=live
    echo "microphone $live $(sed -n "s/^ *\${card##*card} \\[.*\\]: [^ ]* - //p" /proc/asound/cards)"
  done
}
# The screens that are connected, whether they show a picture, and whether one can touch them: a display on a ribbon cable has its
# touch panel on I2C, a monitor's comes over USB (INPUT_PROP_DIRECT, bit 1 of its properties).
displays() {
  [ -d /sys/class/drm ] || return
  echo "displays yes"
  ribbon=plain
  other=plain
  for file in /sys/class/input/event*/device/properties; do
    [ -r "$file" ] && read -r props <"$file" || continue
    case "$props" in *[2367abef]) ;; *) continue ;; esac
    case "$(readlink -f "$file")" in */i2c-*) ribbon=touch ;; *) other=touch ;; esac
  done
  for screen in /sys/class/drm/card*-*; do
    [ "$(cat "$screen/status" 2>/dev/null)" = connected ] || continue
    name=$(basename "$screen" | sed 's/^card[0-9]*-//')
    lit=off
    [ "$(cat "$screen/enabled" 2>/dev/null)" = enabled ] && [ "$(cat "$screen/dpms" 2>/dev/null)" = On ] && lit=on
    size=$(head -1 "$screen/modes" 2>/dev/null)
    case "$name" in DSI-*) touch=$ribbon ;; *) touch=$other ;; esac
    echo "display $name \${size:--} $lit $touch"
  done
}
${HOLDERS}
# The starter's camera program, if it is installed, and the services that made room for it.
program() {
  [ -f ~/pi5-camera/camera.env ] || return
  echo "program $(systemctl --user show pi5-camera -p ActiveState --value) $(sed -n 's/^CAMERA_OPTIONS=//p' ~/pi5-camera/camera.env | head -1)"
  [ -f ~/pi5-camera/stood-aside ] && sed 's/^/aside /' ~/pi5-camera/stood-aside
}
# What the supply said it can give, in mA, a big-endian number the firmware left (Pi 5).
supply=$(od -An -tu1 /proc/device-tree/chosen/power/max_current 2>/dev/null | awk '{ print (($1 * 256 + $2) * 256 + $3) * 256 + $4 }')
hat=$(cat /proc/device-tree/hat*/product 2>/dev/null | tr '\\0' ';' | sed 's/;$//; s/;/; /g')
video=none
asked=0
before=
reader=
if [ "$(hailo)" = "hailo yes" ]; then
  HAILORT_LOGGER_PATH=NONE python3 -c '${CHIP_READER_PY}' "$ticks.chip" ${CHIP_READER} >/dev/null 2>&1 &
  reader=$!
fi
hz=$(getconf CLK_TCK)
then=
while :; do
  echo "@@begin $(date +%s)"
  echo "host $(hostname)"
  echo "model $(tr -d '\\0' 2>/dev/null </proc/device-tree/model)"
  echo "uptime $(cat /proc/uptime)"
  echo "load $(cat /proc/loadavg)"
  echo "cpu $(head -1 /proc/stat)"
  grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
  echo "temp $(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null)"
  echo "throttled $(vcgencmd get_throttled 2>/dev/null)"
  echo "disk $(df -B1 --output=target,size,used / | tail -1)"
  echo "fan $(cat /sys/devices/platform/cooling_fan/hwmon/*/fan1_input 2>/dev/null | head -1)"
  echo "volt $(vcgencmd pmic_read_adc EXT5V_V 2>/dev/null)"
  echo "supply $supply"
  echo "hat $hat"
  hailo
  chip
  network
  microphones
  displays
  program
  holders | sed 's/^/holder /'
  cameras
${shown}
  now=$(cut -d' ' -f1 /proc/uptime)
  cat /proc/[0-9]*/stat 2>/dev/null | awk '{ r = $0; sub(/.*\\) /, "", r); split(r, f, " "); o = index($0, "(")
    print $1, f[12] + f[13], substr($0, o + 1, length($0) - length(r) - o - 2) }' > "$ticks.new"
  if [ -n "$then" ]; then
    awk -v span="$(echo "$now $then $hz" | awk '{ print ($1 - $2) * $3 }')" 'NR == FNR { p[$1] = $2; next }
      ($1 in p) && $2 > p[$1] && span > 0 { n = $0; sub(/^[^ ]+ [^ ]+ /, "", n)
        printf "proc %s %.1f %s\\n", $1, ($2 - p[$1]) * 100 / span, n }' "$ticks" "$ticks.new" | sort -k3 -nr | head -5
  fi
  mv "$ticks.new" "$ticks"
  then=$now
  echo "@@end"
  sleep ${EVERY_S}
done
}
`;
}
