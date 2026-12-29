// The camera program's records (`[SEES] {json}`, `docs/records.md` has the format) and what they add up to. Pure.
import type { About, Frame, Person, Point, Preview, Result, Session, Shape, Sight, Thing, UseCase } from "./schema.ts";
import { ENTRIES_MAX } from "./schema.ts";

/** What a record's line starts with. */
export const SEES = "[SEES] ";
/** What a line starts with that says nothing changed since the last results: they are live still. */
export const STILL = "[STILL] ";
/** What a line starts with that shows a frame in a few big pixels. */
export const PREVIEW = "[PREVIEW] ";
/** What the lines about the chip's models start with. */
export const HAILO = "[HAILO] ";

/** Records kept, results and the rest apart: a live view's results must not push the descriptions out. */
const RESULTS_MAX = 240;
const OTHERS_MAX = 400;
const THINGS_MAX = 100;
/** Body points of a person, in COCO's order. */
const POINTS = 17;
const OUTLINE_MAX = 200;
const CELLS_MAX = 64 * 64;
/** Previews kept: this many of the newest, and of the described frames'. */
const PREVIEWS_MAX = 40;

type At = { readonly source: string; readonly t: number; readonly cursor: string };
export type SeesRecord = At &
	(
		| { readonly kind: "start" | "end" }
		| { readonly kind: "result"; readonly result: Result }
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

type Json = Record<string, unknown>;

/** `values` each read by `read`; `undefined` when it is no list of at most `max`, or one of them is off. */
function listOf<T>(values: unknown, max: number, read: (value: Json) => T | undefined): T[] | undefined {
	if (!Array.isArray(values) || values.length > max) return undefined;
	const found = values.map((value) => (typeof value === "object" && value !== null ? read(value) : undefined));
	return found.includes(undefined) ? undefined : (found as T[]);
}

const numbersOf = (value: unknown, length: number): number[] | undefined =>
	Array.isArray(value) && value.length === length && value.every(isNumber) ? value : undefined;

function thingOf({ label, score, box }: Json): Thing | undefined {
	const edges = numbersOf(box, 4);
	if (!isText(label) || !isNumber(score) || edges === undefined) return undefined;
	const [x, y, w, h] = edges as [number, number, number, number];
	return { label, score, x, y, w, h };
}

function personOf(value: Json): Person | undefined {
	const thing = thingOf({ label: "person", ...value });
	const points = listOf(value.points, POINTS, (point) => {
		const [x, y, score] = numbersOf(point, 3) ?? [];
		return x === undefined ? undefined : { x, y: y!, score: score! };
	});
	return thing === undefined || points?.length !== POINTS ? undefined : { ...thing, points };
}

function shapeOf(value: Json): Shape | undefined {
	const thing = thingOf(value);
	const outline = listOf(value.outline, OUTLINE_MAX, (point): Point | undefined => {
		const [x, y] = numbersOf(point, 2) ?? [];
		return x === undefined ? undefined : { x, y: y! };
	});
	return thing === undefined || outline === undefined ? undefined : { ...thing, outline };
}

/** What a record of `kind` found in its frame. */
function resultOf(kind: UseCase, { things, columns, rows, cells }: Json): Result | undefined {
	switch (kind) {
		case "boxes": {
			const found = listOf(things, THINGS_MAX, thingOf);
			return found && { kind, things: found };
		}
		case "poses": {
			const found = listOf(things, THINGS_MAX, personOf);
			return found && { kind, things: found };
		}
		case "masks": {
			const found = listOf(things, THINGS_MAX, shapeOf);
			return found && { kind, things: found };
		}
		case "depth": {
			if (!Number.isInteger(columns) || !Number.isInteger(rows) || !isText(cells)) return undefined;
			const count = (columns as number) * (rows as number);
			if (count < 1 || count > CELLS_MAX || !/^[0-9a-f]*$/.test(cells) || cells.length !== count * 2)
				return undefined;
			return { kind, columns: columns as number, rows: rows as number, cells };
		}
	}
}

const seconds = (ms: unknown) => (isNumber(ms) ? ms / 1000 : null);

/** The JSON after `tag`, with the source and time every record has. */
function saidOf(text: string, tag: string): { record: Json; source: string; t: number } | undefined {
	if (!text.startsWith(tag)) return undefined;
	let json: unknown;
	try {
		json = JSON.parse(text.slice(tag.length));
	} catch {
		return undefined;
	}
	const record = (json ?? {}) as Json;
	const { src, t } = record;
	return !isText(src) || src === "" || src.length > 40 || !isNumber(t) ? undefined : { record, source: src, t };
}

export type TakenPreview = { readonly source: string; readonly t: number; readonly preview: Preview };

/** A `[PREVIEW]` line; `undefined` for any other line, or one whose shape is off. */
export function previewOf({ text }: { readonly text: string }): TakenPreview | undefined {
	const said = saidOf(text, PREVIEW);
	if (said === undefined) return undefined;
	const { columns, rows, pixels } = said.record;
	if (!Number.isInteger(columns) || !Number.isInteger(rows) || !isText(pixels)) return undefined;
	const [wide, high] = [columns as number, rows as number];
	if (wide < 1 || high < 1 || wide * high > CELLS_MAX) return undefined;
	if (pixels.length !== wide * high * 3 || !/^[0-9a-f]*$/.test(pixels)) return undefined;
	return { source: said.source, t: said.t, preview: { columns: wide, rows: high, pixels } };
}

/** A journal line as a record; `undefined` for any other line, or one whose shape is off. */
export function recordOf({ text, cursor }: { readonly text: string; readonly cursor: string }): SeesRecord | undefined {
	const said = saidOf(text, SEES);
	if (said === undefined) return undefined;
	const { record, source, t } = said;
	const { kind, frame, text: words, ms } = record;
	const at = { source, t, cursor };
	switch (kind) {
		case "start":
		case "end":
			return { ...at, kind };
		case "boxes":
		case "poses":
		case "masks":
		case "depth": {
			const result = resultOf(kind, record);
			return result && { ...at, kind: "result", result };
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

/** Whether `record` is one a plugin showing `use` reads: any but another use case's results. */
export const isFor = (use: UseCase) => (record: SeesRecord) => record.kind !== "result" || record.result.kind === use;

/** `records` with `more`, each once (by the journal's cursor), in time order, the oldest beyond the bounds dropped. */
export function withRecords(records: readonly SeesRecord[], more: readonly SeesRecord[]): readonly SeesRecord[] {
	const known = new Set(records.map(({ cursor }) => cursor));
	const fresh = more.filter(({ cursor }) => !known.has(cursor) && known.add(cursor));
	if (fresh.length === 0) return records;
	const all = [...records, ...fresh].sort((a, b) => a.t - b.t);
	const others = new Set(all.filter(({ kind }) => kind !== "result").slice(-OTHERS_MAX));
	// A description needs what was found in its frame, however old it is.
	const described = new Set(
		[...others].flatMap((each) => (each.kind === "about" ? [frameKey(each.source, each.frame)] : [])),
	);
	const newest = new Set(all.filter(({ kind }) => kind === "result").slice(-RESULTS_MAX));
	return all.filter((each) => others.has(each) || newest.has(each) || described.has(frameKey(each.source, each.t)));
}

/** The records after `until`: a line about a frame from before goes with its frame. */
export function recordsAfter(records: readonly SeesRecord[], until: number): readonly SeesRecord[] {
	return records.filter((each) => ("frame" in each ? Math.min(each.frame, each.t) : each.t) > until);
}

/** `previews` with `more`, each once, in time order: the newest ones, and those of the frames `records` describe. */
export function withPreviews(
	previews: readonly TakenPreview[],
	more: readonly TakenPreview[],
	records: readonly SeesRecord[],
): readonly TakenPreview[] {
	if (more.length === 0) return previews;
	const all = new Map([...previews, ...more].map((each) => [frameKey(each.source, each.t), each]));
	const sorted = [...all.values()].sort((a, b) => a.t - b.t);
	const described = new Set(
		records.flatMap((each) => (each.kind === "about" ? [frameKey(each.source, each.frame)] : [])),
	);
	const kept = new Set([
		...sorted.slice(-PREVIEWS_MAX),
		...sorted.filter(({ source, t }) => described.has(frameKey(source, t))).slice(-PREVIEWS_MAX),
	]);
	return sorted.filter((each) => kept.has(each));
}

/** The newest preview of the run the newest result is from: another run's shows another scene. */
export function previewNow(records: readonly SeesRecord[], previews: readonly TakenPreview[]): TakenPreview | null {
	const newest = newestOf(records);
	if (newest === null) return null;
	const starts = records.flatMap(({ kind, source, t }) => (kind === "start" && source === newest.source ? [t] : []));
	const from = starts.findLast((t) => t <= newest.t) ?? Number.NEGATIVE_INFINITY;
	const until = starts.find((t) => t > newest.t) ?? Number.POSITIVE_INFINITY;
	return previews.findLast(({ source, t }) => source === newest.source && t >= from && t < until) ?? null;
}

type Building = Session & { readonly results: Map<number, Result>; readonly seen: Set<string> };

/**
 * The records as sessions, the newest first: each start to end of one source, a description on the frame it is about,
 * and a line said on the description of its frame, else on the newest one before it. Records after an end, or whose
 * start is no longer known, open a session of their own. A session with nothing in it (another use case's) is left out, and
 * so is all but the newest `ENTRIES_MAX` entries.
 */
export function sessionsOf(records: readonly SeesRecord[], previews: readonly TakenPreview[] = []): Session[] {
	const shown = new Map(previews.map(({ source, t, preview }) => [frameKey(source, t), preview]));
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
			results: new Map(),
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
			case "result": {
				const { t, result } = record;
				session.results.set(t, result);
				session.frames++;
				if (result.kind !== "depth") for (const { label } of result.things) session.seen.add(label);
				break;
			}
			case "about": {
				const { t, frame: at, text, first, look } = record;
				let frame = session.described.find((each) => each.t === at);
				if (frame === undefined) {
					frame = { t: at, result: null, preview: null, abouts: [] };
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
	const filled = sessions.filter(({ frames, described, says }) => frames + described.length + says.length > 0);
	const all = filled
		.slice(-ENTRIES_MAX)
		.reverse()
		.map(({ results, seen, ...session }) => ({
			...session,
			labels: [...seen],
			described: session.described
				.map((frame) => ({
					...frame,
					result: results.get(frame.t) ?? null,
					preview: shown.get(frameKey(session.source, frame.t)) ?? null,
				}))
				.sort((a, b) => b.t - a.t),
		}));
	return newestEntries(all);
}

/** The newest `ENTRIES_MAX` entries of `sessions` (the newest first); each session keeps its counts and labels. */
function newestEntries(sessions: readonly Session[]): Session[] {
	let left = ENTRIES_MAX;
	const kept: Session[] = [];
	for (const session of sessions) {
		if (left === 0) break;
		const described = session.described.slice(0, left);
		const room = left - described.length;
		const says = room === 0 ? [] : session.says.slice(-room);
		left -= Math.max(1, described.length + says.length);
		kept.push({ ...session, described, says });
	}
	return kept;
}

/** The description a line belongs to: its frame's newest, else the newest one so far. */
function aboutFor(described: readonly Frame[], frame: number): About | undefined {
	const own = described.find(({ t }) => t === frame)?.abouts.at(-1);
	return own ?? described.flatMap(({ abouts }) => abouts).reduce<About | undefined>(newer, undefined);
}
const newer = (best: About | undefined, each: About) => (best === undefined || each.t >= best.t ? each : best);

/** The newest result. */
export function newestOf(records: readonly SeesRecord[]): Sight["newest"] {
	const newest = records.findLast((record) => record.kind === "result");
	return newest?.kind === "result" ? { t: newest.t, source: newest.source, result: newest.result } : null;
}

/** What a live file said last: newer than the journal's, and only good while the program runs. */
export type Glimpse = { readonly newest: Sight["newest"]; readonly preview: TakenPreview | null };

/** `glimpse` with a line of the live file, for a plugin showing `use`; the same one when the line says nothing new for it. */
export function withGlimpse(glimpse: Glimpse, text: string, use: UseCase): Glimpse {
	const preview = previewOf({ text });
	if (preview !== undefined) return { ...glimpse, preview };
	const record = recordOf({ text, cursor: "" });
	if (record?.kind !== "result" || !isFor(use)(record)) return glimpse;
	const { t, source, result } = record;
	return { ...glimpse, newest: { t, source, result } };
}

/** The newest result and its preview, of what the journal has and `glimpse`. */
export function latestOf(
	records: readonly SeesRecord[],
	previews: readonly TakenPreview[],
	glimpse: Glimpse,
): Pick<Sight, "newest" | "preview"> {
	const kept = newestOf(records);
	// Something is said in the journal first: without it, or from elsewhere, a glimpse is another run's.
	const goesOn = kept !== null && glimpse.newest?.source === kept.source && glimpse.newest.t > kept.t;
	const shown = previewNow(records, previews);
	const newer = kept !== null && glimpse.preview?.source === kept.source && glimpse.preview.t > (shown?.t ?? kept.t);
	return { newest: goesOn ? glimpse.newest : kept, preview: (newer ? glimpse.preview : shown)?.preview ?? null };
}

/** Whether the program found something since it last started: an older run's results say nothing about now. */
export function foundInThisRun(records: readonly SeesRecord[]): boolean {
	const newest = newestOf(records);
	if (newest === null || records.at(-1)!.kind === "end") return false;
	const started = records.findLast(({ kind }) => kind === "start");
	return started === undefined || newest.t >= started.t;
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
