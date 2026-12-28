// What the title bar says of a Raspberry Pi: the worst first, else its temperature.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Snapshot } from "../../raspi/contract.ts";
import { healthOf } from "../health.ts";

const FINE = { temperature: 51.7, throttled: { now: [], past: ["throttled"] }, voltage: 5.08 };
const health = (over: Partial<Pick<Snapshot, "temperature" | "throttled" | "voltage">> = {}) =>
	healthOf({ status: "online", snapshot: { ...FINE, ...over } as unknown as Snapshot }, 75);

it("says the temperature, from good to bad as it nears its alarm", () => {
	assert.deepEqual(health(), { level: "good", says: 52 });
	assert.deepEqual(health({ temperature: 70 }), { level: "warning", says: 70 });
	assert.deepEqual(health({ temperature: 75 }), { level: "bad", says: 75 });
	assert.equal(health({ temperature: null }), undefined);
});

it("says what slows it down now, not what did before", () => {
	assert.deepEqual(health({ throttled: { now: ["throttled"], past: [] } }), { level: "warning", says: "throttled" });
	assert.deepEqual(health({ throttled: { now: ["under-voltage", "throttled"], past: [] } }), {
		level: "warning",
		says: "lowPower",
	});
	assert.deepEqual(health({ voltage: 4.7 }), { level: "warning", says: "lowPower" });
	assert.deepEqual(health({ temperature: 80, voltage: 4.7 }), { level: "bad", says: 80 });
});

it("never shows an old temperature for one that is away", () => {
	const snapshot = FINE as unknown as Snapshot;
	assert.deepEqual(healthOf({ status: "offline", snapshot }, 75), { level: "bad", says: "offline" });
	assert.deepEqual(healthOf({ status: "connecting", snapshot: null }, 75), { level: "warning", says: "connecting" });
});
