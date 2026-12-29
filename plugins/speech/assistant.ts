// How the starter's voice assistant (`starter/assistant.py`, the user service `pi5-assistant`) stands, from what the monitor knows. Pure.
import { PROGRAM, sameUnit } from "../raspi/camera-program.ts";
import type { ServiceName, Snapshot } from "../raspi/contract.ts";

/** The assistant's unit. */
export const ASSISTANT: ServiceName = { name: "pi5-assistant", user: true };

export type Standing =
	/** It takes the button. */
	| { readonly is: "ready" }
	/** Its models load. */
	| { readonly is: "loading" }
	/** It runs, but the monitor doesn't watch it: nobody sees its turns. */
	| { readonly is: "unwatched" }
	/** `camera`: the camera program has the chip; `others`: whoever else has it, whom nobody stops from here. */
	| { readonly is: "off"; readonly failed: boolean; readonly camera: boolean; readonly others: readonly string[] }
	/** Not installed, or not watched: another assistant may talk here. */
	| { readonly is: "absent" };

export function standingOf({
	services,
	holders,
	program,
}: Pick<Snapshot, "services" | "holders" | "program">): Standing {
	const service = services.find((each) => sameUnit(each, ASSISTANT));
	if (service === undefined)
		return { is: holders.some(({ unit }) => unit !== null && sameUnit(unit, ASSISTANT)) ? "unwatched" : "absent" };
	switch (service.active) {
		case "active":
			return { is: "ready" };
		case "activating":
			return { is: "loading" };
		case "not-found":
			return { is: "absent" };
		default:
			return {
				is: "off",
				failed: service.active === "failed",
				camera: program !== null && !program.pretend && program.active === "active",
				others: holders.flatMap(({ unit, command }) =>
					unit !== null && (sameUnit(unit, PROGRAM) || sameUnit(unit, ASSISTANT)) ? [] : [unit?.name ?? command],
				),
			};
	}
}
