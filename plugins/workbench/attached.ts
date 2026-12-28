// Which of the parts the monitored Raspberry Pi really has, from its newest sample. Pure.
import { STARTING_S } from "../raspi/alarms.ts";
import type { Snapshot } from "../raspi/contract.ts";

/** `silent`: the HAT is on, but its chip isn't on the PCIe bus. `unknown`: nobody can tell, so the picture stays as it is. */
export type Attached = {
	readonly hat: "here" | "silent" | "missing" | "unknown";
	readonly camera: "here" | "missing" | "unknown";
};

export const UNKNOWN: Attached = { hat: "unknown", camera: "unknown" };

export function attachedOf(snapshot: Pick<Snapshot, "cameras" | "hailo" | "hat" | "uptime"> | null): Attached {
	if (snapshot === null) return UNKNOWN;
	const { cameras, hailo, hat, uptime } = snapshot;
	// Right after the start the driver and the cameras aren't up yet.
	const missing = uptime < STARTING_S ? "unknown" : "missing";
	return {
		hat: hailo === null ? "unknown" : hailo ? "here" : hat !== null && /\bAI HAT/i.test(hat) ? "silent" : missing,
		camera: cameras === null ? "unknown" : cameras.length > 0 ? "here" : missing,
	};
}
