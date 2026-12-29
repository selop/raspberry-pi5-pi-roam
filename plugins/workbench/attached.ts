// Which of the parts the monitored Raspberry Pi really has, from its newest sample. Pure.
import { STARTING_S } from "../raspi/alarms.ts";
import type { Snapshot } from "../raspi/contract.ts";

/** `silent`: the HAT is on, but its chip isn't on the PCIe bus. `unknown`: nobody can tell, so the picture stays as it is. */
export type Attached = {
	readonly hat: "here" | "silent" | "missing" | "unknown";
	readonly camera: "here" | "missing" | "unknown";
	readonly cooler: "here" | "missing" | "unknown";
	readonly microphone: "here" | "missing" | "unknown";
	/** One on a ribbon cable (DSI); a monitor on HDMI is none of the parts. */
	readonly display: "here" | "missing" | "unknown";
};

export const UNKNOWN: Attached = {
	hat: "unknown",
	camera: "unknown",
	cooler: "unknown",
	microphone: "unknown",
	display: "unknown",
};

/** The display on a ribbon cable, of all the screens. */
export const ribbonDisplay = (displays: Snapshot["displays"]): NonNullable<Snapshot["displays"]>[number] | undefined =>
	displays?.find(({ name }) => name.startsWith("DSI-"));

export function attachedOf(
	snapshot: Pick<
		Snapshot,
		"cameras" | "displays" | "fan" | "hailo" | "hat" | "microphones" | "model" | "uptime"
	> | null,
): Attached {
	if (snapshot === null) return UNKNOWN;
	const { cameras, displays, fan, hailo, hat, microphones, model, uptime } = snapshot;
	// Right after the start the driver and the cameras aren't up yet.
	const missing = uptime < STARTING_S ? "unknown" : "missing";
	return {
		hat: hailo === null ? "unknown" : hailo ? "here" : hat !== null && /\bAI HAT/i.test(hat) ? "silent" : missing,
		camera: cameras === null ? "unknown" : cameras.length > 0 ? "here" : missing,
		microphone: microphones === null ? "unknown" : microphones.length > 0 ? "here" : missing,
		display: displays === null ? "unknown" : ribbonDisplay(displays) !== undefined ? "here" : missing,
		// A Pi 5 finds a fan on its socket at the start, and tells its speed from then on, 0 too; older ones have no such socket.
		cooler: fan !== null ? "here" : model.startsWith("Raspberry Pi 5") ? missing : "unknown",
	};
}
