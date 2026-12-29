// Ask the camera (`selop.hailo-ask.camera`): questions to the camera program on a watched Raspberry Pi and its answers, read from
// its journal. Words only. Data only: every facet imports it.
import {
	arr,
	bool,
	editor,
	type IdOf,
	method,
	nul,
	num,
	obj,
	participant,
	type Schema,
	type Static,
	str,
	union,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { PiId } from "../raspi/contract.ts";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";

/** How many answers are shown. */
export const ANSWERS_MAX = 50;

const orNull = <T>(schema: Schema<T>) => union([schema, nul()]);

/** A question as the camera program takes it: one line. */
export const Question = str({ min: 1, max: 300 });

export const Answer = obj({
	/** The question's id. */
	ask: str(),
	question: str(),
	/** `null` when it couldn't answer: `error` says why. */
	text: orNull(str()),
	error: orNull(str()),
	/** When the frame was taken, by the Raspberry Pi's clock, in epoch ms. */
	frame: num(),
	/** From the frame to the answer. */
	secs: num(),
	/** What the other models recognised in that frame, each label once; empty for nothing or nobody looked. */
	saw: arr(str()),
});
export type Answer = Static<typeof Answer>;

export const Asked = obj({
	pi: orNull(PiId),
	/** The journal was read once (or the Raspberry Pi is away): what follows is what there is. */
	ready: bool(),
	online: bool(),
	/** The newest first. */
	answers: arr(Answer),
});
export type Asked = Static<typeof Asked>;

export const CameraView = askPlugin.view("camera");

export const CameraKind = askPlugin.thing("camera", {
	version: 1,
	make: { atLeast: editor },
	state: { asked: whileFollowed(Asked) },
	methods: {
		/** Asks, and answers with the answer; a camera program that takes no questions, or none within a minute, is refused. */
		ask: method(obj({ question: Question }), Answer),
	},
	ticks: {
		// As the Pi's log, which the answers are read from.
		read: { label: messages.message("tickRead"), gives: ["asked"], atLeast: participant },
		// Apart: who asks decides what the camera looks for in someone's room.
		question: { label: messages.message("tickAsk"), gives: ["read", "ask"], atLeast: editor },
	},
	input: obj({ pi: PiId }),
});

export type CameraId = IdOf<typeof CameraKind>;
export const CameraId = str<CameraId>({ min: 1, max: 200 });
