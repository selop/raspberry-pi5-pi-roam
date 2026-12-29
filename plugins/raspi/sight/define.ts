// The one kind each of the plugins has: a camera on a watched Raspberry Pi (`selop.raspi`), shown as the plugin's use
// case. One shape for all of them, so one server, one page and one set of tools serve them.
import {
	editor,
	method,
	nul,
	num,
	obj,
	participant,
	type plugin,
	str,
	type ThingId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { PiId } from "../contract.ts";
import { Chip, Sight } from "./schema.ts";
import type { SightMessages } from "./texts.ts";

type Plugin = ReturnType<typeof plugin>;

export function defineSight(maker: Plugin, messages: SightMessages) {
	const View = maker.view("camera");
	const KindV1 = maker.thing("camera", {
		version: 1,
		make: { atLeast: editor },
		state: { sight: whileFollowed(Sight) },
		methods: {
			/** Asks the chip now. */
			chip: method(obj({}), Chip),
		},
		ticks: {
			// As the Pi's log, which it is read from.
			read: { label: messages.message("tickRead"), gives: ["sight", "chip"], atLeast: participant },
		},
		input: obj({ pi: PiId }),
	});
	// Version 2: its history can be deleted, for everyone who sees the camera.
	const Kind = KindV1.evolve(
		(e) =>
			e
				/** Shows nothing from `until` or before any more: a time of the Raspberry Pi's, in epoch ms. */
				.addMethod("deleteHistory", obj({ until: num() }), nul())
				.addTick("tidy", { label: messages.message("tickTidy"), gives: ["deleteHistory"] }),
		{ for: { tidy: "people" }, atLeast: { tidy: editor } },
	);
	return { maker, messages, View, Kind };
}

export type SightPlugin = ReturnType<typeof defineSight>;

/** A camera's id, whichever plugin's. */
export const CameraId = str<ThingId>({ min: 1, max: 200 });
