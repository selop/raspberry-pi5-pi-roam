// Which parts are drawn as there: only what a sample rules out goes.
import assert from "node:assert/strict";
import { it } from "node:test";
import { attachedOf } from "../attached.ts";

const PI = { model: "Raspberry Pi 5 Model B Rev 1.1", uptime: 1000 };
const FULL = {
	...PI,
	fan: 0,
	microphones: [{ name: "Yeti Nano", live: false }],
	displays: [{ name: "DSI-2", size: "800 × 480", on: true, touch: true }],
	hat: "Raspberry Pi AI Hat+ 2, Model Hailo-10H 8GB",
	hailo: true,
	cameras: [{ name: "imx708", size: null }],
};
const BARE = { ...PI, fan: null, microphones: [], displays: [], hat: null, hailo: false, cameras: [] };

it("tells what is there from what is missing", () => {
	assert.deepEqual(attachedOf(FULL), {
		hat: "here",
		camera: "here",
		cooler: "here",
		microphone: "here",
		display: "here",
	});
	assert.deepEqual(attachedOf(BARE), {
		hat: "missing",
		camera: "missing",
		cooler: "missing",
		microphone: "missing",
		display: "missing",
	});
	// A Hailo on another board (an M.2 HAT+), and another HAT without one.
	assert.equal(attachedOf({ ...FULL, hat: "M.2 HAT+" }).hat, "here");
	assert.equal(attachedOf({ ...BARE, hat: "Sense HAT" }).hat, "missing");
	assert.equal(attachedOf({ ...FULL, hailo: false }).hat, "silent");
	// A monitor on HDMI is no display on a ribbon.
	const monitor = { name: "HDMI-A-1", size: null, on: true, touch: false };
	assert.equal(attachedOf({ ...FULL, displays: [monitor] }).display, "missing");
});

it("takes nothing away that it can't tell", () => {
	const unknown = { hat: "unknown", camera: "unknown", cooler: "unknown", microphone: "unknown", display: "unknown" };
	assert.deepEqual(attachedOf(null), unknown);
	assert.deepEqual(attachedOf({ ...BARE, uptime: 20 }), unknown);
	assert.deepEqual(
		attachedOf({
			...BARE,
			hailo: null,
			cameras: null,
			displays: null,
			microphones: null,
			model: "Raspberry Pi 4 Model B Rev 1.4",
		}),
		unknown,
	);
});
