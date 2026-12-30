#!/bin/sh
# Records what a Raspberry Pi plays through its speaker, for a demo film: the sound itself, no microphone. Ctrl-C ends it.
#   scripts/record-speaker.sh pi@raspberrypi.local [out/speaker.wav]
# Nothing is stored there: the sound comes over SSH as it plays. Needs PipeWire on the Raspberry Pi, and ffmpeg here.
set -eu
[ $# -ge 1 ] || { sed -n '2,4s/^# *//p' "$0" >&2; exit 2; }
host=$1
out=${2:-out/speaker.wav}
case $host in -*) echo "The first argument is the Raspberry Pi's SSH host." >&2; exit 2 ;; esac
command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null || { echo "It needs ffmpeg here." >&2; exit 1; }
[ ! -e "$out" ] || { echo "$out is there already." >&2; exit 1; }
mkdir -p "$(dirname "$out")"
raw=$out.raw
[ ! -e "$raw" ] || { echo "$raw is there already: a recording that wasn't converted." >&2; exit 1; }
trap : INT TERM
echo "Recording what $host plays. Ctrl-C when you are done." >&2
# The sink's own output, not a microphone: without a sink it must fail, not fall back to one.
ssh -o BatchMode=yes -- "$host" 'sink=$(wpctl inspect @DEFAULT_AUDIO_SINK@ | sed -n "s/.*node\.name = \"\(.*\)\"/\1/p")
  [ -n "$sink" ] || { echo "No speaker found there." >&2; exit 1; }
  exec pw-record -P "{ stream.capture.sink = true }" --target "$sink" --raw --format s16 --rate 48000 --channels 2 -' >"$raw" || true
[ -s "$raw" ] || { rm -f "$raw"; echo "Nothing was recorded." >&2; exit 1; }
ffmpeg -v error -n -f s16le -ar 48000 -ac 2 -i "$raw" "$out" || { echo "Not converted; the recording is kept in $raw." >&2; exit 1; }
rm "$raw"
echo "$out: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out") s" >&2
