// The camera program's answers (`[SEES] {"kind":"answer",…}`, `docs/records.md`) and the command that asks it. Pure.
import { recordOf, SEES } from "../raspi/sight/records.ts";
import type { Answer } from "./contract.ts";
import { ANSWERS_MAX } from "./contract.ts";

type Line = { readonly text: string; readonly cursor: string };

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A journal line as an answer; `undefined` for any other. What was recognised comes with the frame's own records. */
export function answerOf({ text }: Pick<Line, "text">): Answer | undefined {
	if (!text.startsWith(SEES)) return undefined;
	let json: Record<string, unknown>;
	try {
		json = JSON.parse(text.slice(SEES.length)) ?? {};
	} catch {
		return undefined;
	}
	const { kind, ask, question, frame, t, text: words, error } = json;
	if (kind !== "answer" || !isText(ask) || !isText(question) || !isNumber(frame) || !isNumber(t)) return undefined;
	if (!isText(words) && !isText(error)) return undefined;
	return {
		ask,
		question,
		text: isText(words) ? words : null,
		error: isText(error) ? error : null,
		frame,
		secs: Math.max(0, (t - frame) / 1000),
		saw: [],
	};
}

/** What was recognised in each frame, by its time: a frame's results come right before its answer. */
export type Seen = ReadonlyMap<number, readonly string[]>;

/** Frames whose labels are remembered: an answer needs only the newest one before it. */
const FRAMES_MAX = 50;

/** `seen` with the labels `lines` hold, and `answers` with their answers in front, each once, the newest first. */
export function withLines(
	{ seen, answers }: { readonly seen: Seen; readonly answers: readonly Answer[] },
	lines: readonly Line[],
): { readonly seen: Seen; readonly answers: readonly Answer[] } {
	const frames = new Map(seen);
	let all = answers;
	for (const line of lines) {
		const record = recordOf(line);
		if (record?.kind === "result" && record.result.kind !== "depth") {
			const labels = record.result.things.map(({ label }) => label);
			frames.set(record.t, [...new Set([...(frames.get(record.t) ?? []), ...labels])]);
			for (const old of [...frames.keys()].slice(0, -FRAMES_MAX)) frames.delete(old);
		}
		const answer = answerOf(line);
		if (answer === undefined || all.some(({ ask }) => ask === answer.ask)) continue;
		all = [{ ...answer, saw: [...(frames.get(answer.frame) ?? [])] }, ...all]
			.sort((a, b) => b.frame - a.frame)
			.slice(0, ANSWERS_MAX);
	}
	return { seen: frames, answers: all };
}

/** What `askCommand` prints when no program takes questions. */
export const NOBODY = "nobody listens";

/**
 * The shell command that hands the camera program a question. The question travels as base64, so nothing in it is ever read by a
 * shell; `PI5_CAMERA_SOCKET` is only for tests.
 */
export function askCommand(ask: string, question: string): string {
	const asked = Buffer.from(JSON.stringify({ ask, question })).toString("base64");
	const send = [
		"import base64,os,socket,sys",
		'path=os.environ.get("PI5_CAMERA_SOCKET") or "/run/user/%d/pi5-camera.sock"%os.getuid()',
		"try: socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM).sendto(base64.b64decode(sys.argv[1]),path)",
		`except OSError: print("${NOBODY}")`,
	].join("\n");
	return `python3 -c '${send}' ${asked}`;
}
