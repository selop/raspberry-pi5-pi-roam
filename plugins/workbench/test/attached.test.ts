// Which parts are drawn as there: only what a sample rules out goes.
import assert from "node:assert/strict";
import { it } from "node:test";
import { attachedOf } from "../attached.ts";

const PI = { model: "Raspberry Pi 5 Model B Rev 1.1", uptime: 1000 };
const FULL = {
	...PI,
	fan: 0,
	microphones: [{ name: "Yeti Nano", live: false }],
	hat: "Raspberry Pi AI Hat+ 2, Model Hailo-10H 8GB",
	hailo: true,
	cameras: [{ name: "imx708", size: null }],
};
const BARE = { ...PI, fan: null, microphones: [], hat: null, hailo: false, cameras: [] };

it("tells what is there from what is missing", () => {
	assert.deepEqual(attachedOf(FULL), { hat: "here", camera: "here", cooler: "here", microphone: "here" });
	assert.deepEqual(attachedOf(BARE), { hat: "missing", camera: "missing", cooler: "missing", microphone: "missing" });
	// A Hailo on another board (an M.2 HAT+), and another HAT without one.
	assert.equal(attachedOf({ ...FULL, hat: "M.2 HAT+" }).hat, "here");
	assert.equal(attachedOf({ ...BARE, hat: "Sense HAT" }).hat, "missing");
	assert.equal(attachedOf({ ...FULL, hailo: false }).hat, "silent");
});

it("takes nothing away that it can't tell", () => {
	const unknown = { hat: "unknown", camera: "unknown", cooler: "unknown", microphone: "unknown" };
	assert.deepEqual(attachedOf(null), unknown);
	assert.deepEqual(attachedOf({ ...BARE, uptime: 20 }), unknown);
	assert.deepEqual(
		attachedOf({ ...BARE, hailo: null, cameras: null, microphones: null, model: "Raspberry Pi 4 Model B Rev 1.4" }),
		unknown,
	);
});
