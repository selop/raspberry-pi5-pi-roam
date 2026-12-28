// The camera program's records (`[SEES] {json}`, the README has the format) and what they add up to. Pure.
import type { About, Frame, Session, Sight, Thing } from "./contract.ts";
import { SESSIONS_MAX } from "./contract.ts";

/** What a record's line starts with. */
export const SEES = "[SEES] ";
/** What the lines about the chip's models start with. */
export const HAILO = "[HAILO] ";

/** Records kept, boxes and the rest apart: a live view's boxes must not push the descriptions out. */
const BOXES_MAX = 240;
const OTHERS_MAX = 400;
const THINGS_MAX = 100;

type At = { readonly source: string; readonly t: number; readonly cursor: string };
export type SeesRecord = At &
	(
		| { readonly kind: "start" | "end" }
		| { readonly kind: "boxes"; readonly things: Thing[] }
		| {
				readonly kind: "about";
				readonly frame: number;
				readonly text: string;
				readonly first: number | null;
				readonly look: number | null;
		  }
		| { readonly kind: "say"; readonly frame: number; readonly text: string }
	);

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === "string";

function thingOf(value: unknown): Thing | undefined {
	const { label, score, box } = (value ?? {}) as { label?: unknown; score?: unknown; box?: unknown };
	if (!isText(label) || !isNumber(score) || !Array.isArray(box) || box.length !== 4 || !box.every(isNumber))
		return undefined;
	const [x, y, w, h] = box as [number, number, number, number];
	return { label, score, x, y, w, h };
}

const seconds = (ms: unknown) => (isNumber(ms) ? ms / 1000 : null);

/** A journal line as a record; `undefined` for any other line, or one whose shape is off. */
export function recordOf({ text, cursor }: { readonly text: string; readonly cursor: string }): SeesRecord | undefined {
	if (!text.startsWith(SEES)) return undefined;
	let json: unknown;
	try {
		json = JSON.parse(text.slice(SEES.length));
	} catch {
		return undefined;
	}
	const { kind, src, t, things, frame, text: words, ms } = (json ?? {}) as Record<string, unknown>;
	if (!isText(src) || src === "" || src.length > 40 || !isNumber(t)) return undefined;
	const at = { source: src, t, cursor };
	switch (kind) {
		case "start":
		case "end":
			return { ...at, kind };
		case "boxes": {
			if (!Array.isArray(things) || things.length > THINGS_MAX) return undefined;
			const found = things.map(thingOf);
			return found.includes(undefined) ? undefined : { ...at, kind, things: found as Thing[] };
		}
		case "about": {
			if (!isNumber(frame) || !isText(words)) return undefined;
			const { first, look } = (ms ?? {}) as { first?: unknown; look?: unknown };
			return { ...at, kind, frame, text: words, first: seconds(first), look: seconds(look) };
		}
		case "say":
			return isNumber(frame) && isText(words) ? { ...at, kind, frame, text: words } : undefined;
		default:
			return undefined;
	}
}

const frameKey = (source: string, t: number) => `${source} ${t}`;

/** `records` with `more`, each once (by the journal's cursor), in time order, the oldest beyond the bounds dropped. */
export function withRecords(records: readonly SeesRecord[], more: readonly SeesRecord[]): readonly SeesRecord[] {
	const known = new Set(records.map(({ cursor }) => cursor));
	const fresh = more.filter(({ cursor }) => !known.has(cursor) && known.add(cursor));
	if (fresh.length === 0) return records;
	const all = [...records, ...fresh].sort((a, b) => a.t - b.t);
	const others = new Set(all.filter(({ kind }) => kind !== "boxes").slice(-OTHERS_MAX));
	// A description needs its frame's boxes, however old they are.
	const described = new Set(
		[...others].flatMap((each) => (each.kind === "about" ? [frameKey(each.source, each.frame)] : [])),
	);
	const boxes = all.filter(({ kind }) => kind === "boxes");
	const newest = new Set(boxes.slice(-BOXES_MAX));
	return all.filter((each) => others.has(each) || newest.has(each) || described.has(frameKey(each.source, each.t)));
}

type Building = Session & { readonly things: Map<number, Thing[]>; readonly seen: Set<string> };

/**
 * The records as sessions, the newest first: each start to end of one source, a description on the frame it is about,
 * and a line said on the description of its frame, else on the newest one before it. Records after an end, or whose
 * start is no longer known, open a session of their own.
 */
export function sessionsOf(records: readonly SeesRecord[]): Session[] {
	const sessions: Building[] = [];
	const running = new Map<string, Building>();
	const opened = ({ source, t }: At): Building => {
		const session: Building = {
			source,
			start: t,
			end: null,
			last: t,
			frames: 0,
			labels: [],
			described: [],
			says: [],
			things: new Map(),
			seen: new Set(),
		};
		sessions.push(session);
		running.set(source, session);
		return session;
	};
	for (const record of records) {
		if (record.kind === "start") {
			opened(record);
			continue;
		}
		if (record.kind === "end") {
			const session = running.get(record.source);
			if (session !== undefined) session.end = session.last = record.t;
			running.delete(record.source);
			continue;
		}
		const session = running.get(record.source) ?? opened(record);
		session.last = record.t;
		switch (record.kind) {
			case "boxes":
				session.things.set(record.t, record.things);
				session.frames++;
				for (const { label } of record.things) session.seen.add(label);
				break;
			case "about": {
				const { t, frame: at, text, first, look } = record;
				let frame = session.described.find((each) => each.t === at);
				if (frame === undefined) {
					frame = { t: at, things: null, abouts: [] };
					session.described.push(frame);
				}
				frame.abouts.push({ t, text, secs: (t - at) / 1000, first, look, says: [] });
				break;
			}
			case "say": {
				const say = { t: record.t, text: record.text, secs: (record.t - record.frame) / 1000 };
				const about = aboutFor(session.described, record.frame);
				(about ?? session).says.push(say);
			}
		}
	}
	return sessions
		.slice(-SESSIONS_MAX)
		.reverse()
		.map(({ things, seen, ...session }) => ({
			...session,
			labels: [...seen],
			described: session.described
				.map((frame) => ({ ...frame, things: things.get(frame.t) ?? null }))
				.sort((a, b) => b.t - a.t),
		}));
}

/** The description a line belongs to: its frame's newest, else the newest one so far. */
function aboutFor(described: readonly Frame[], frame: number): About | undefined {
	const own = described.find(({ t }) => t === frame)?.abouts.at(-1);
	return own ?? described.flatMap(({ abouts }) => abouts).reduce<About | undefined>(newer, undefined);
}
const newer = (best: About | undefined, each: About) => (best === undefined || each.t >= best.t ? each : best);

/** The newest boxes. */
export function newestOf(records: readonly SeesRecord[]): Sight["newest"] {
	const boxes = records.findLast((record) => record.kind === "boxes");
	return boxes?.kind === "boxes" ? { t: boxes.t, source: boxes.source, things: boxes.things } : null;
}

/**
 * `[HAILO] loaded YOLOv11m + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s` and `[HAILO] unloaded`: what is on the chip;
 * `undefined` for any other line.
 */
export function loadedOf({ at, text }: { readonly at: number; readonly text: string }): Sight["loaded"] | undefined {
	if (text === `${HAILO}unloaded`) return null;
	const match = /^\[HAILO\] loaded (.+?)(?: \(HailoRT ([^)]+)\))?(?: in [\d.]+ s)?$/.exec(text);
	return match === null ? undefined : { at, models: match[1]!, runtime: match[2] ?? null };
}
