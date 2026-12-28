import assert from "node:assert/strict";
import { it } from "node:test";
import { modelsOf } from "../chip.ts";
import { lit, scene } from "../hardware.ts";

it("tells language models from the others", () => {
	const kinds = (loaded: string) =>
		modelsOf(loaded).map(({ name, language }) => `${language ? "words" : "other"} ${name}`);
	assert.deepEqual(kinds("YOLOv11m + Qwen3-VL-2B + YOLO-World"), [
		"other YOLOv11m",
		"words Qwen3-VL-2B",
		"other YOLO-World",
	]);
	assert.deepEqual(kinds("yolov8s_pose_h10 + scdepthv3 + clip_vit_b_32"), [
		"other yolov8s_pose",
		"other scdepthv3",
		"other clip_vit_b_32",
	]);
	assert.deepEqual(kinds("Llama-3.2-1B-Instruct.hef + my-own-1.5b"), ["words Llama-3.2-1B", "words my-own-1.5b"]);
	assert.deepEqual(modelsOf(""), []);
});

it("lights the memory's cells as far as it is full", () => {
	assert.deepEqual([0, 0.01, 0.62, 1].map(lit), [0, 1, 15, 24]);
});

it("puts a plate on the chip for each model", () => {
	const load = { full: 0.6, models: modelsOf("a + b + Qwen3-VL-2B"), rise: 1 };
	assert.equal(scene(1, load).length - scene(1).length, 3);
	// Put together, they lie in the chip.
	assert.equal(scene(0, load).length, scene(0).length);
});
