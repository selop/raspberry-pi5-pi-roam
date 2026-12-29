// The painting order and the projection, without a page.
import assert from "node:assert/strict";
import { it } from "node:test";
import { offsets, scene } from "../hardware.ts";
import { ordered, prism, rect, view } from "../solids.ts";

const seen = (yaw: number) => view(yaw, [0, 0, 0], 1, [0, 0]);

it("paints what is behind first, from wherever one looks", () => {
	const near = prism("near", [0.5, 0, 0], "z", rect(0, 0, 10, 10), 0, 10);
	const far = prism("far", [0.5, 0, 0], "z", rect(0, 12, 10, 10), 0, 10);
	const over = prism("over", [0.5, 0, 0], "z", rect(0, 0, 10, 22), 12, 14);
	const order = (yaw: number) => ordered([over, near, far], seen(yaw)).map(({ part }) => part);
	// Seen from the front right, then from behind.
	assert.deepEqual(order(0), ["far", "near", "over"]);
	assert.deepEqual(order(Math.PI), ["near", "far", "over"]);
});

it("paints every solid once, taken apart or not", () => {
	for (const open of [0, 0.5, 1])
		for (const yaw of [-0.65, 0, 0.95])
			for (const shows of [undefined, "on", "off"] as const) {
				const solids = scene(open, undefined, shows);
				assert.equal(new Set(ordered(solids, seen(yaw))).size, solids.length);
			}
});

it("lifts the HAT off and moves the camera away", () => {
	assert.ok(offsets(1).hat[2] > offsets(0).hat[2] + 20);
	assert.ok(offsets(1).camera[0] < offsets(0).camera[0]);
});
