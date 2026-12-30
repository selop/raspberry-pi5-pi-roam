// Switching the starter's camera program (`starter/`, the user service `pi5-camera`) from here: which use cases it runs, who holds
// the Hailo chip and the camera instead, and the script that hands them over and back. Pure text and data.
import type { ServiceName, Snapshot, Task } from "./contract.ts";
import { quoted } from "./probe.ts";

/** The program's unit. */
export const PROGRAM: ServiceName = { name: "pi5-camera", user: true };

export const sameUnit = (a: ServiceName, b: ServiceName): boolean => a.name === b.name && a.user === b.user;

/** What its options may hold: `install.sh` passes on nothing else, so they need no quotes. */
const OPTIONS = /^[A-Za-z0-9 ,./_~=-]*$/;
const TASK_OPTION = /(?:^|\s)--task[ =]([a-z,]+)/;

/** The use cases among `options`; detection when they name none, as the program has it. */
export const tasksOf = (options: string): string[] => (TASK_OPTION.exec(options)?.[1] ?? "detection").split(",");

/** `options` with `tasks` in place of the ones they have; `undefined` for options nobody wrote with `install.sh`. */
export function optionsWith(options: string, tasks: readonly Task[]): string | undefined {
	if (!OPTIONS.test(options)) return undefined;
	return [`--task ${tasks.join(",")}`, options.replace(TASK_OPTION, "").trim()]
		.filter((each) => each !== "")
		.join(" ");
}

export type Standing = {
	/** `absent`: the program isn't installed, or this Raspberry Pi hasn't said yet. */
	readonly is: "on" | "off" | "absent";
	/** The use cases to ask for to turn this one on, or off. */
	readonly next: readonly Task[];
	/** The services that have to stop first. */
	readonly stops: readonly ServiceName[];
	/** The programs in the way that are no service: nobody can stop them from here. */
	readonly blocked: readonly string[];
	/** The services that start again once nothing runs here any more. */
	readonly back: readonly ServiceName[];
};

const running = (active: string): boolean => active === "active" || active === "activating" || active === "reloading";

/** The use cases that run now. */
export const tasksNow = ({ active, tasks }: NonNullable<Snapshot["program"]>): readonly Task[] =>
	running(active) ? tasks : [];

/** How `task` stands in `snapshot`. */
export function standingOf(snapshot: Pick<Snapshot, "program" | "holders" | "aside">, task: Task): Standing {
	const { program, holders, aside } = snapshot;
	if (program === null) return { is: "absent", next: [], stops: [], blocked: [], back: [] };
	const now = tasksNow(program);
	const on = now.includes(task);
	const next = on ? now.filter((each) => each !== task) : [...now, task];
	// Made-up results need neither the chip nor the camera.
	const others = on || program.pretend ? [] : holders.filter(({ unit }) => unit === null || !sameUnit(unit, PROGRAM));
	return {
		is: on ? "on" : "off",
		next,
		stops: others.flatMap(({ unit }) => unit ?? []),
		blocked: others.flatMap(({ unit, command }) => (unit === null ? [command] : [])),
		back: on && next.length === 0 ? aside : [],
	};
}

/** In the command line of the monitor's own look at the chip (`probe.ts`), which opens it for a moment and is no user of it. */
export const CHIP_READER = "pi-roam-chip-reader";

/**
 * Shell: `holders` prints who holds the Hailo chip or the camera, one `<user|system> <unit or -> <command>` a line. The desktop's
 * sound and video server looks at cameras without using them.
 */
export const HOLDERS = `holders() {
  for pid in $(fuser /dev/hailo[0-9]* /dev/h1x-[0-9]* /dev/media* 2>/dev/null | tr ' ' '\\n' | sort -u); do
    case "$(ps -o comm= -p "$pid")" in '' | pipewire* | wireplumber*) continue ;; esac
    case "$(ps -o args= -p "$pid")" in *${CHIP_READER}*) continue ;; esac
    scope=user
    unit=$(ps -o uunit= -p "$pid" | tr -d ' ')
    case $unit in *.service) ;; *) scope=system; unit=$(ps -o unit= -p "$pid" | tr -d ' ') ;; esac
    case $unit in user@* | session-*) unit=- ;; *.service) unit=\${unit%.service} ;; *) unit=- ;; esac
    echo "$scope $unit $(ps -o args= -p "$pid" | cut -c1-200)"
  done
}`;

const unitLine = ({ name, user }: ServiceName): string => `${user ? "user" : "system"} ${name}`;

/** What both ways need: one at a time, and starting again what stood aside (`~/pi5-camera/stood-aside`, one unit a line). */
const COMMON = `cd ~/pi5-camera 2>/dev/null || { echo "the camera program isn't installed" >&2; exit 1; }
exec 9>switch.lock
flock -n 9 || { echo "someone is switching it just now" >&2; exit 1; }
ctl() {
  scope=$1; shift
  if [ "$scope" = user ]; then systemctl --user "$@"; else sudo -n systemctl "$@"; fi
}
# Starts the units listed in a file; those that don't start stay in it.
back() {
  [ -f "$1" ] || return 0
  : >"$1.left"
  while read -r scope unit; do ctl "$scope" start "$unit" </dev/null 9>&- || echo "$scope $unit" >>"$1.left"; done <"$1"
  if [ -s "$1.left" ]; then mv "$1.left" "$1"; echo "not started again: $(cat "$1")" >&2; return 1; fi
  rm -f "$1" "$1.left"
}
`;

/**
 * How long either command may take, in ms, when `services` stop or start for it, one after the other: systemd gives each 90 s to
 * stop, and the starter's assistant 120 s to start; the camera program is one more, and is watched for some seconds.
 */
export const switchMs = (services: number): number => 30_000 + 120_000 * (services + 1);

/**
 * The command that turns every use case off, also for the Raspberry Pi's next start (`install.sh` enables the program), and starts
 * again what stood aside for them.
 */
export const HAND_BACK = `${COMMON}systemctl --user stop pi5-camera 9>&- && back stood-aside
code=$?
systemctl --user --quiet disable pi5-camera && exit $code`;

/**
 * The command that runs the program with `options` (`optionsWith`'s). Whoever holds the chip or the camera is stopped for it, and
 * noted to start again, but only one of `stops`, which someone agreed to: anybody else, and nothing is touched. When the program
 * doesn't stay up, all is as it was.
 */
export function startCommand(options: string, stops: readonly ServiceName[]): string {
	const pretend = options.includes("--pretend");
	const agreed = stops.map(unitLine).join("\n");
	return `${COMMON}${HOLDERS}
case ${quoted(options)} in *--pretend* | *--depth-model*) ;; *depth*)
  [ -s scdepthv3.hef ] || [ -s /usr/share/hailo-models/scdepthv3.hef ] || {
    echo "depth estimation's model isn't there yet: run starter/install.sh with --task depth once" >&2; exit 1; } ;;
esac
agreed=${quoted(agreed)}
: >asking
${pretend ? "" : "holders >held"}
${pretend ? ": >held" : ""}
while read -r scope unit command; do
  [ "$scope $unit" = "user pi5-camera" ] && continue
  [ "$unit" = - ] && { echo "$command is no service: stop it yourself first" >&2; exit 1; }
  printf '%s\\n' "$agreed" | grep -qxF "$scope $unit" || { echo "$unit uses the chip or the camera now: look again" >&2; exit 1; }
  grep -qxF "$scope $unit" asking || echo "$scope $unit" >>asking
done <held
was=$(systemctl --user show pi5-camera -p ActiveState --value)
cp camera.env camera.env.before
undo() {
  mv camera.env.before camera.env
  if [ "$was" = active ]; then systemctl --user restart pi5-camera 9>&-; else systemctl --user stop pi5-camera 9>&-; fi
  back asking
  if [ -f stood-aside.before ]; then mv stood-aside.before stood-aside; else rm -f stood-aside; fi
}
rm -f stood-aside.before
[ -f stood-aside ] && cp stood-aside stood-aside.before
# Noted before anything stops: whatever happens then, handing back finds them.
while read -r line; do grep -qsxF "$line" stood-aside || echo "$line" >>stood-aside; done <asking
while read -r scope unit; do
  ctl "$scope" stop "$unit" </dev/null 9>&- || { stuck=$unit; undo; echo "$stuck didn't stop" >&2; exit 1; }
done <asking
printf 'CAMERA_OPTIONS=%s\\n' ${quoted(options)} >camera.env
systemctl --user reset-failed pi5-camera 2>/dev/null
systemctl --user restart pi5-camera 9>&- || { undo; echo "the camera program didn't start" >&2; exit 1; }
# It fails within seconds where the chip or a model is missing; loading the models takes longer than anyone waits here.
for _ in 1 2 3 4 5 6 7 8; do
  sleep 1
  [ "$(systemctl --user show pi5-camera -p ActiveState --value)" = active ] && continue
  why=$(journalctl --user -u pi5-camera -n 20 -o cat -q --no-pager | grep -v '^\\[' | tail -1 | cut -c1-200)
  undo
  echo "the camera program stopped again: $why" >&2
  exit 1
done
# Who stood aside may start with the Raspberry Pi again: the program must not meet them there. Otherwise it comes back itself.
next=enable
[ -f stood-aside ] && while read -r scope unit; do
  systemctl "--$scope" --quiet is-enabled "$unit" </dev/null >/dev/null 2>&1 && next=disable
done <stood-aside
systemctl --user --quiet $next pi5-camera || { undo; echo "what starts with the Raspberry Pi couldn't be changed ($next pi5-camera)" >&2; exit 1; }
rm -f asking held camera.env.before stood-aside.before`;
}
