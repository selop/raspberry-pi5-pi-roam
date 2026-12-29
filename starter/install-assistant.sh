#!/bin/sh
# Puts the voice assistant on a Raspberry Pi as a user service, or takes it off again. Run it from your own machine.
#   starter/install-assistant.sh pi@raspberrypi.local [assistant.py's options]
#   starter/install-assistant.sh pi@raspberrypi.local --remove
# It touches ~/pi5-assistant and the user service pi5-assistant there, nothing else, and needs no sudo.
set -eu
[ $# -ge 1 ] || { sed -n '2,5s/^# *//p' "$0" >&2; exit 2; }
host=$1
shift
case $host in -*) echo "The first argument is the Raspberry Pi's SSH host." >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)

if [ "${1:-}" = --remove ]; then
  # Its models and the key in secrets.env go too: they are all in its folder.
  ssh -- "$host" 'systemctl --user disable --now pi5-assistant 2>/dev/null
    rm -f ~/.config/systemd/user/pi5-assistant.service; rm -rf ~/pi5-assistant; systemctl --user daemon-reload'
  echo "Removed from $host."
  exit
fi

case "$*" in *[!A-Za-z0-9\ ,./_~=:-]*) echo "An option holds a character this script doesn't pass on." >&2; exit 2 ;; esac
language=en
case " $* " in *" --language de "* | *" --language=de "*) language=de ;; esac
brain=chip
case " $* " in *" --brain cloud "* | *" --brain=cloud "*) brain=cloud ;; esac
voice=$(printf %s "$*" | sed -n 's/.*--voice[ =]\([A-Za-z]*\).*/\1/p')
case " $* " in *" --llm"[\ =]*) model=theirs ;; *) model=ours ;; esac
pretend=
case " $* " in *" --pretend "*) pretend=yes ;; esac

if [ -z "$pretend" ] && [ "$brain" = chip ]; then
  # Before anything is downloaded: only one program can hold the chip.
  ssh -- "$host" 'hailortcli fw-control identify 2>/dev/null | grep -q HAILO10H && exit
    for device in /dev/hailo[0-9]* /dev/h1x-[0-9]*; do [ -e "$device" ] || continue
      for pid in $(fuser "$device" 2>/dev/null); do
        case "$(ps -o args= -p "$pid")" in *pi5-assistant/assistant.py*) exit 0 ;; esac
        echo "The Hailo chip is in use: $(ps -o args= -p "$pid" | cut -c1-120)" >&2; done; done
    echo "It thinks on a Hailo-10H that is free. Stop what uses it (use cases: turn them off), or install with --brain cloud." >&2; exit 1'
fi

ssh -- "$host" 'mkdir -p ~/pi5-assistant/models ~/.config/systemd/user'
scp -q "$here/assistant.py" "$host:pi5-assistant/assistant.py"
if [ -n "$pretend" ]; then
  ssh -- "$host" 'ln -sfn /usr/bin/python3 ~/pi5-assistant/python'
else
  echo "Downloading what it needs, the first time some minutes …"
  ssh -- "$host" "language=$language brain=$brain model=$model voice=$voice sh -s" <<'REMOTE'
set -eu
cd ~/pi5-assistant
command -v arecord >/dev/null || { echo "It needs arecord and aplay: sudo apt install alsa-utils" >&2; exit 1; }
arecord -l 2>/dev/null | grep -q '^card' || { echo "No microphone found: plug one in (arecord -l lists it)." >&2; exit 1; }
# An environment of its own; HailoRT's Python comes from the system.
[ -x venv/bin/python ] || python3 -m venv --system-site-packages venv
venv/bin/python -m pip install -q --disable-pip-version-check moonshine-voice==0.1.6 onnxruntime "$([ "$language" = en ] && echo ptts==0.10.0 || echo piper-tts==1.9.2)"
# The service starts `python`: this environment's, or the system's with --pretend. No link: Python finds its environment by its path.
printf '#!/bin/sh\nexec "$HOME/pi5-assistant/venv/bin/python" "$@"\n' >python.new && chmod +x python.new && mv -f python.new python
get() { # file, address
  [ -s "models/$1" ] && return
  echo "  $1"
  curl -fsSL -C - -o "models/$1.part" "$2" && mv "models/$1.part" "models/$1"
}
get silero_vad.onnx https://raw.githubusercontent.com/snakers4/silero-vad/v6.3/src/silero_vad/data/silero_vad.onnx
echo 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31  models/silero_vad.onnx' | sha256sum -c --quiet
hub=https://huggingface.co
if [ "$language" = en ]; then
  mkdir -p models/phonon-en
  for part in config.json tokenizer.json default-voice.safetensors model.q8.gguf; do
    get "phonon-en/$part" "$hub/gradium/phonon-31m-en/resolve/0a1604157a6c659480e779361a61f809451d0d49/$part"
  done
  if [ -n "$voice" ] && [ ! -s "models/voice-$voice.safetensors" ]; then
    voices=$hub/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403
    file=$(curl -fsSL "$voices/voices.jsonl" | venv/bin/python -c 'import json, sys
print(*(each["filename"] for each in map(json.loads, sys.stdin) if each["name"] == sys.argv[1]))' "$voice")
    [ -n "$file" ] || { echo "There is no voice $voice: $hub/gradium/phonon-voices lists them." >&2; exit 1; }
    get "voice-$voice.safetensors" "$voices/$file"
  fi
else
  for part in .onnx.json .onnx; do
    get "de_DE-thorsten-medium$part" "$hub/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium$part"
  done
fi
if [ ! -e "models/moonshine-$language" ]; then
  echo "  moonshine-$language"
  path=$(venv/bin/python - "$language" <<'PYTHON'
import sys
from pathlib import Path
from moonshine_voice import ModelArch, get_model_for_language
print(get_model_for_language(sys.argv[1], ModelArch.SMALL_STREAMING, cache_root=Path("models/moonshine"),
                             on_progress=lambda *_: None)[0])
PYTHON
  )
  ln -sfn "$(realpath "$path")" "models/moonshine-$language"
fi
if [ "$brain" = chip ] && [ "$model" = ours ]; then
  # 2.5 GB, for the HailoRT installed here.
  version=$(hailortcli --version | sed -n 's/.*version \([0-9.]*\).*/\1/p')
  get Qwen2.5-1.5B-Instruct.hef "https://dev-public.hailo.ai/v$version/blob/Qwen2.5-1.5B-Instruct.hef"
fi
if [ "$brain" = cloud ] && ! grep -q '^ANTHROPIC_API_KEY=.' secrets.env 2>/dev/null; then
  [ -e secrets.env ] || (umask 077; echo 'ANTHROPIC_API_KEY=' >secrets.env)
  echo "Put your key into ~/pi5-assistant/secrets.env there, then run this again." >&2; exit 1
fi
REMOTE
fi
scp -q "$here/pi5-assistant.service" "$host:.config/systemd/user/pi5-assistant.service"
echo "ASSISTANT_OPTIONS=$*" | ssh -- "$host" 'cat > ~/pi5-assistant/assistant.env
  systemctl --user daemon-reload && systemctl --user enable pi5-assistant && systemctl --user stop pi5-assistant && systemctl --user start --no-block pi5-assistant; sleep 1'
echo "Waiting until it is ready (loading the models takes a while) …"
ssh -- "$host" 'since=$(systemctl --user show pi5-assistant -p InvocationID --value)
  said() { journalctl --user _SYSTEMD_INVOCATION_ID="$since" -o cat -q --no-pager 2>/dev/null; }
  for _ in $(seq 60); do
    if said | grep -q "^Ready"; then echo "It is ready: press Talk on the Speech Pipeline."; exit 0; fi
    # Another run already, or none: it ended.
    [ "$(systemctl --user show pi5-assistant -p InvocationID --value)" = "$since" ] || break
    case $(systemctl --user show pi5-assistant -p SubState --value) in start | running) ;; *) break ;; esac
    sleep 1
  done
  echo "It is not ready. The last it said:" >&2; said | tail -5 | cut -c1-300 >&2; exit 1'
echo "It stops when nobody is logged in there, unless you let it stay: ssh $host 'sudo loginctl enable-linger \$USER'"
