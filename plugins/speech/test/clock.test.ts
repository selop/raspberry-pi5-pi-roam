// The time a turn is drawn at, with records that come in bursts and late.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BEHIND_MS, type Clock, Glide, heardAt, movedOn } from "../clock.ts";

const FRAME = 1000 / 60;

describe("the clock", () => {
	it("runs evenly however unevenly records arrive", () => {
		// Records of every 250 ms, each on its way for 50 to 250 ms; this page's clock is 1000 behind.
		const arrivals = Array.from({ length: 40 }, (_, n) => ({
			last: 5000 + n * 250,
			here: 4000 + n * 250 + [50, 200, 90, 250][n % 4]!,
		}));
		let clock: Clock = heardAt(undefined, 5000, 5000, 4050);
		let next = 1;
		const steps: number[] = [];
		for (let now = 4050 + FRAME; now < 13_000; now += FRAME) {
			while (arrivals[next] !== undefined && arrivals[next]!.here <= now) {
				clock = heardAt(clock, 5000, arrivals[next]!.last, now);
				next++;
			}
			const moved = movedOn(clock, now, FRAME, null);
			steps.push(moved.at - clock.at);
			clock = moved;
		}
		// Once it is as far behind as it stays, every frame is as long as every other.
		for (const step of steps.slice(60)) assert.ok(Math.abs(step - FRAME) < 1, `${step}`);
		assert.ok(steps.every((step) => step >= 0));
	});

	it("shows a moment only once its loudness is here", () => {
		const clock = heardAt(undefined, 0, 1000, 500);
		assert.equal(movedOn(clock, 700, 200, null).at, 1200 - BEHIND_MS);
	});

	it("stops at the turn's end, and starts over for another turn", () => {
		const clock = { start: 0, ahead: 0, at: 990 };
		assert.equal(movedOn(clock, 5000, FRAME, 1000).at, 1000);
		assert.equal(heardAt(clock, 9000, 9000, 100).at, 9000);
	});

	it("goes there at once after the page was hidden", () => {
		assert.equal(movedOn({ start: 0, ahead: 0, at: 0 }, 60_000, FRAME, null).at, 60_000 - BEHIND_MS);
	});
});

describe("a glide", () => {
	it("follows exactly, and glides when the target means something else", () => {
		const glide = new Glide();
		assert.equal(glide.to(100, "a", 16), 100);
		assert.equal(glide.to(116, "a", 16), 116);
		assert.equal(glide.to(500, "b", 0), 116, "from where it was");
		const next = glide.to(500, "b", 16);
		assert.ok(next > 116 && next < 200);
		assert.equal(glide.to(500, "b", Number.POSITIVE_INFINITY), 500);
	});
});
