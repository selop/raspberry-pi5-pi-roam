// What a voice assistant says about its turns, as the plugin holds it: text, times and loudness, never sound. Times are
// the Raspberry Pi's, in epoch ms.
import { arr, bool, int, nul, num, obj, oneOf, type Schema, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { PiId } from "../raspi/contract.ts";

/** The most turns a pipeline shows. */
export const TURNS_MAX = 20;
/** One loudness value per this many ms. */
export const BIN_MS = 100;

const orNull = <T>(schema: Schema<T>) => union([schema, nul()]);

/** Loudness over time: a value from 0 to 100 for each `BIN_MS` since `from`. */
export const Loudness = obj({ from: num(), values: arr(int()) });
export type Loudness = Static<typeof Loudness>;

/** One sentence on its way through text to speech to the speaker; `null` is what didn't happen, or wasn't said. */
export const Sentence = obj({
	text: str(),
	/** Said to fill the wait ("Let me see."), so no part of the answer. */
	filler: bool(),
	engine: orNull(str()),
	/** Handed to text to speech. */
	make: orNull(num()),
	/** Its first sound was ready. */
	voiced: orNull(num()),
	/** All of it was. */
	made: orNull(num()),
	/** It began to sound, and ended. */
	play: orNull(num()),
	played: orNull(num()),
});
export type Sentence = Static<typeof Sentence>;

export const STAGES = ["mic", "stt", "think", "tts", "speaker"] as const;
export type Stage = (typeof STAGES)[number];

/** One turn: from the wake word (or whatever began it) until the assistant is idle again. */
export const Turn = obj({
	start: num(),
	/** What began it, in the program's words. */
	by: orNull(str()),
	end: orNull(num()),
	/** Why it ended early. */
	why: orNull(str()),
	/** Its newest record. */
	last: num(),
	mic: orNull(Loudness),
	/** The recording ended, and what ended it. */
	paused: orNull(num()),
	/** Their last word ended, before the pause that ended the recording. */
	spoken: orNull(num()),
	endedBy: orNull(str()),
	/** The words so far, and when they were final. */
	words: str(),
	heard: orNull(num()),
	engine: orNull(str()),
	/** Who thinks, by the model's name. */
	thinker: orNull(str()),
	/** What it did to find the answer, one thing after the other. */
	doing: arr(obj({ t: num(), text: str() })),
	sentences: arr(Sentence),
	speaker: orNull(Loudness),
	/** What it sounds through, by its name. */
	output: orNull(str()),
	/** What went wrong, and where. */
	failed: arr(obj({ t: num(), stage: oneOf(...STAGES), text: str() })),
});
export type Turn = Static<typeof Turn>;

export const Now = obj({
	/** The Raspberry Pi it is on. */
	pi: orNull(PiId),
	/** The journal was read once (or the Raspberry Pi is away): what follows is what there is. */
	ready: bool(),
	/** The Raspberry Pi answers. */
	online: bool(),
	/** The newest turn is running. */
	live: bool(),
	/** The newest turn. */
	turn: orNull(Turn),
});
export type Now = Static<typeof Now>;
