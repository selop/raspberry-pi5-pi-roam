// Alarms: a pure step from what was known before and the newest look at the Pi to the alarms that turned on or went
// away. The monitor runs it at each sample, at a drop, and every 30 s while the Pi is away.
import { PROGRAM, sameUnit } from "./camera-program.ts";
import type { Alarm, AlarmKind, Now, Service, Snapshot } from "./contract.ts";

const KINDS: readonly AlarmKind[] = ["unreachable", "hot", "throttled", "power", "service", "camera"];
const MINUTE = 60_000;
/** SSH over Wi-Fi drops for seconds now and then; only this long without the Pi, with this machine awake, is an alarm. */
export const UNREACHABLE = 10 * MINUTE;
/** While the Pi is away looks come every 30 s; a longer gap means this machine slept, and the count starts again. */
const ASLEEP = MINUTE;
/** A kind fires at most once per this long, and again only after it cleared. */
export const QUIET = 30 * MINUTE;
/** Hot clears only this far under its limit, so a temperature on the limit doesn't flap. */
const COOLER = 3;
/** A 5 V supply below this is sagging. */
export const SAG = 4.8;
/** A camera comes up some seconds after the start: before this a missing one means nothing. */
export const STARTING_S = 120;
/** What a service is on its way to another state: no fault yet. */
const SETTLING: readonly string[] = ["activating", "deactivating", "reloading"];
/** A restart from here this recent explains a service's alarm. */
const PLANNED = 3 * MINUTE;

/**
 * What is wrong of one kind, in words, by the part it is about: a service, a camera, or `""` for the Raspberry Pi itself.
 * `null` for a part this look can't tell of.
 */
type Parts = Readonly<Record<string, string | null>>;
const pi = (words: string | null): Parts => (words === null ? {} : { "": words });

export type Watch = {
	/** The kinds that are on, each with the parts known to be wrong: another one that joins them is an alarm of its own. */
	readonly active: Partial<Record<AlarmKind, readonly string[]>>;
	/** When each kind last fired. */
	readonly fired: Partial<Record<AlarmKind, number>>;
	/** Restarts per service at the last sample; `null` before the first. */
	readonly restarts: Readonly<Record<string, number>> | null;
	/** Every camera seen so far: one of them missing is an alarm, a Raspberry Pi without any never. */
	readonly cameras: readonly string[];
	/** While away: since when this machine is awake without the Pi, and its last look. */
	readonly away: { readonly since: number; readonly last: number } | null;
};

export type Look = Pick<Now, "status" | "down" | "error"> & {
	readonly at: number;
	/** The sample that came with this look; `null` for a drop or the timer. */
	readonly snapshot: Snapshot | null;
	readonly hot: number;
	/** When someone last restarted a service from here. */
	readonly restartedAt: number | null;
};

/** An alarm to record; `planned` when a restart from here explains it, so nobody needs telling. */
export type Fired = Alarm & { readonly planned: boolean };

export const WATCHING: Watch = { active: {}, fired: {}, restarts: null, cameras: [], away: null };

const keyOf = ({ name, user }: Pick<Service, "name" | "user">) => `${user ? "user" : "system"} ${name}`;

/** Each camera by its name, a second one of a name as `imx708 (2)`. */
function camerasOf(sample: Snapshot): string[] {
	const seen = new Map<string, number>();
	return (sample.cameras ?? []).map(({ name }) => {
		const nth = (seen.get(name) ?? 0) + 1;
		seen.set(name, nth);
		return nth === 1 ? name : `${name} (${nth})`;
	});
}

function awayNow(watch: Watch, look: Look): Watch["away"] {
	if (look.status !== "offline" || look.down === null) return null;
	const { since, last } = watch.away ?? { since: look.down, last: look.down };
	return { since: look.at - last > ASLEEP ? look.at : since, last: look.at };
}

/** What is wrong per kind; no parts when it is fine, no entry when this look can't tell. */
function found(watch: Watch, look: Look, away: Watch["away"]): Partial<Record<AlarmKind, Parts>> {
	const wrong: Partial<Record<AlarmKind, Parts>> = {};
	if (look.status === "online") wrong.unreachable = {};
	else if (away !== null && look.at - away.since > UNREACHABLE) {
		const minutes = Math.round((look.at - away.since) / MINUTE);
		wrong.unreachable = pi(`unreachable for ${minutes} min${look.error === null ? "" : ` (${look.error})`}`);
	}
	const sample = look.snapshot;
	if (sample === null) return wrong;
	const limit = watch.active.hot !== undefined ? look.hot - COOLER : look.hot;
	wrong.hot = pi(sample.temperature !== null && sample.temperature >= limit ? `${sample.temperature} °C` : null);
	const throttled = sample.throttled?.now ?? [];
	const slowed = throttled.filter((name) => name !== "under-voltage");
	wrong.throttled = pi(slowed.length > 0 ? slowed.join(", ") : null);
	const power = [
		...(throttled.includes("under-voltage") ? ["under-voltage"] : []),
		...(sample.voltage !== null && sample.voltage < SAG ? [`supply at ${sample.voltage} V`] : []),
	];
	wrong.power = pi(power.length > 0 ? power.join(", ") : null);
	// Off on purpose: the camera program nobody turned on, and what stood aside for it while it runs.
	const working = sample.program?.active === "active" || sample.program?.active === "activating";
	const meant = (each: Service) =>
		(sameUnit(each, PROGRAM) && each.active === "inactive") ||
		(working && sample.aside.some((unit) => sameUnit(unit, each)));
	wrong.service = Object.fromEntries(
		sample.services.flatMap((each): [string, string | null][] => {
			// While it starts or stops nobody knows how that goes: neither an alarm nor its end.
			const settling = SETTLING.includes(each.active);
			const before = watch.restarts?.[keyOf(each)];
			const words = [
				...(before !== undefined && each.restarts > before ? [`${each.name} restarted by itself`] : []),
				...(each.active === "active" || settling ? [] : [`${each.name} is ${each.active}`]),
			];
			if (words.length > 0 && !meant(each)) return [[keyOf(each), words.join("; ")]];
			return settling ? [[keyOf(each), null]] : [];
		}),
	);
	if (sample.cameras !== null && sample.uptime >= STARTING_S) {
		const here = camerasOf(sample);
		const gone = watch.cameras.filter((name) => !here.includes(name));
		wrong.camera = Object.fromEntries(gone.map((name) => [name, `${name} not found any more`]));
	}
	return wrong;
}

/**
 * One step. The first sample only sets the baseline: what is already wrong then stays quiet until it clears and comes
 * back (a server's restart repeats no alarm); unreachable needs none.
 */
export function evaluate(watch: Watch, look: Look): { watch: Watch; alarms: Fired[] } {
	const baseline = look.snapshot !== null && watch.restarts === null;
	const away = awayNow(watch, look);
	const wrong = found(watch, look, away);
	const active = { ...watch.active };
	const fired = { ...watch.fired };
	const alarms: Fired[] = [];
	const planned = (kind: AlarmKind) =>
		kind === "service" && look.restartedAt !== null && look.at - look.restartedAt < PLANNED;
	for (const kind of KINDS) {
		const parts = wrong[kind];
		if (parts === undefined) continue;
		if (Object.keys(parts).length === 0) {
			if (active[kind] === undefined) continue;
			delete active[kind];
			// Known from the baseline but never told: its end is no news either.
			if (fired[kind] !== undefined) alarms.push({ at: look.at, kind, detail: "", cleared: true, planned: false });
			continue;
		}
		const known = active[kind]?.filter((part) => part in parts);
		if (known !== undefined) active[kind] = known;
		const joined = Object.keys(parts).filter((part) => parts[part] !== null && known?.includes(part) !== true);
		if (joined.length === 0) continue;
		const told = !baseline || kind === "unreachable";
		if (told && look.at - (fired[kind] ?? Number.NEGATIVE_INFINITY) < QUIET) continue;
		active[kind] = [...(known ?? []), ...joined];
		if (!told) continue;
		fired[kind] = look.at;
		const detail = joined.map((part) => parts[part]).join("; ");
		alarms.push({ at: look.at, kind, detail, cleared: false, planned: planned(kind) });
	}
	const restarts =
		look.snapshot === null
			? watch.restarts
			: Object.fromEntries(look.snapshot.services.map((each) => [keyOf(each), each.restarts]));
	const cameras =
		look.snapshot === null ? watch.cameras : [...new Set([...watch.cameras, ...camerasOf(look.snapshot)])];
	return { watch: { active, fired, restarts, cameras, away }, alarms };
}
