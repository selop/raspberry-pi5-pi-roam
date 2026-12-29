// The pipeline kind (`selop.speech.pipeline`): the voice assistant on a watched Raspberry Pi (`selop.raspi`), its turn now
// and the ones before. Nothing is stored but which Raspberry Pi it is on.
import { arr, editor, type IdOf, obj, participant, str, whileFollowed } from "@earendil-works/pi-roam/v1";
import { PiId } from "../raspi/contract.ts";
import { messages } from "./messages.ts";
import { speechPlugin } from "./plugin.ts";
import { Now, Turn } from "./schema.ts";

export const PipelineView = speechPlugin.view("pipeline");

export const PipelineKind = speechPlugin.thing("pipeline", {
	version: 1,
	make: { atLeast: editor },
	state: {
		now: whileFollowed(Now),
		/** The turns before the newest, the newest first. */
		past: whileFollowed(arr(Turn)),
	},
	ticks: {
		// As the Pi's log, which it is read from.
		read: { label: messages.message("tickRead"), gives: ["now", "past"], atLeast: participant },
	},
	input: obj({ pi: PiId }),
});

export type PipelineId = IdOf<typeof PipelineKind>;
export const PipelineId = str<PipelineId>({ min: 1, max: 200 });
