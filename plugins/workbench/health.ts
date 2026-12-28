// How a Raspberry Pi is doing in one word or number, for the title bar: the worst of what is wrong now, else how warm it is.
import { SAG } from "../raspi/alarms.ts";
import type { Now } from "../raspi/contract.ts";

/** This many °C under its alarm temperature it is worth a look. */
const WARM = 5;

export type Health = {
	readonly level: "good" | "warning" | "bad";
	/** What to say: a text of the plugin's, or the temperature in whole °C. */
	readonly says: "connecting" | "offline" | "lowPower" | "throttled" | number;
};

/** `undefined`: nothing to say (a Raspberry Pi that doesn't tell its temperature, and nothing is wrong). */
export function healthOf({ status, snapshot }: Pick<Now, "status" | "snapshot">, hot: number): Health | undefined {
	if (status === "offline") return { level: "bad", says: "offline" };
	if (status === "connecting" || snapshot === null) return { level: "warning", says: "connecting" };
	const { temperature, throttled, voltage } = snapshot;
	const now = throttled?.now ?? [];
	if (temperature !== null && temperature >= hot) return { level: "bad", says: Math.round(temperature) };
	if (now.includes("under-voltage") || (voltage !== null && voltage < SAG))
		return { level: "warning", says: "lowPower" };
	if (now.length > 0) return { level: "warning", says: "throttled" };
	if (temperature === null) return undefined;
	return { level: temperature >= hot - WARM ? "warning" : "good", says: Math.round(temperature) };
}
