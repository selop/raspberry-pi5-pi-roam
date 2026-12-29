// How the starter's assistant stands, from a monitor's sample.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Snapshot } from "../../raspi/contract.ts";
import { ASSISTANT, standingOf } from "../assistant.ts";

type Known = Parameters<typeof standingOf>[0];
const sample = (active: string | null, more: Partial<Known> = {}): Known => ({
	services: active === null ? [] : [{ ...ASSISTANT, active, since: null, restarts: 0 }],
	holders: [],
	program: null,
	...more,
});
const program = { active: "active", options: "", tasks: [], pretend: false } satisfies Snapshot["program"];
const camera = { unit: { name: "pi5-camera", user: true }, command: "camera.py" };

it("knows whether it takes the button, and who has the chip instead", () => {
	assert.deepEqual(standingOf(sample("active")), { is: "ready" });
	assert.deepEqual(standingOf(sample("activating")), { is: "loading" });
	assert.deepEqual(standingOf(sample("not-found")), { is: "absent" });
	const off = { is: "off", failed: false, camera: false, others: [] };
	assert.deepEqual(standingOf(sample("inactive")), off);
	assert.deepEqual(standingOf(sample("failed")), { ...off, failed: true });
	assert.deepEqual(standingOf(sample("inactive", { program, holders: [camera] })), { ...off, camera: true });
	const made = standingOf(sample("inactive", { program: { ...program, pretend: true } }));
	assert.deepEqual(made, off, "a made-up camera needs no chip");
	const others = [{ unit: null, command: "mine.py" }];
	assert.deepEqual(standingOf(sample("inactive", { holders: others })), { ...off, others: ["mine.py"] });
});

it("tells an assistant nobody watches from none", () => {
	assert.deepEqual(standingOf(sample(null)), { is: "absent" });
	const holders = [{ unit: ASSISTANT, command: "assistant.py" }];
	assert.deepEqual(standingOf(sample(null, { holders })), { is: "unwatched" });
});
