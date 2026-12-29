// The pipeline kind (`selop.speech.pipeline`): the voice assistant on a watched Raspberry Pi (`selop.raspi`), its turn now
// and the ones before. Nothing is stored but which Raspberry Pi it is on.
import { arr, bool, editor, type IdOf, method, obj, participant, str, whileFollowed } from "@earendil-works/pi-roam/v1";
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
	methods: {
		/** Makes the starter's assistant listen (`on`) or stop, whatever it does; another assistant takes no buttons and is refused. */
		talk: method(obj({ on: bool() }), obj({})),
	},
	ticks: {
		// As the Pi's log, which it is read from.
		read: { label: messages.message("tickRead"), gives: ["now", "past"], atLeast: participant },
		// Apart: it opens a microphone in someone's room.
		listen: { label: messages.message("tickTalk"), gives: ["read", "talk"], atLeast: editor },
	},
	input: obj({ pi: PiId }),
});

export type PipelineId = IdOf<typeof PipelineKind>;
export const PipelineId = str<PipelineId>({ min: 1, max: 200 });
