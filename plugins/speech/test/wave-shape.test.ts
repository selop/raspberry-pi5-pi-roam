import assert from "node:assert/strict";
import { it } from "node:test";
import { outline } from "../wave-shape.ts";

const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number);

it("draws a sound as one closed shape, the same above and below the middle", () => {
	const path = outline([0, 80, 20], 100, 100);
	assert.match(path, /^M0 48\.5(Q[\d. ]+){3}L300 51\.5(Q[\d. ]+){3}Z$/);
	const ys = numbers(path).filter((_, at) => at % 2 === 1);
	assert.deepEqual([Math.min(...ys), Math.max(...ys)], [10, 90], "as high as the loudest, and no higher");
});

it("draws silence as a line, and nothing as nothing", () => {
	const ys = numbers(outline([0, 0], 100, 100)).filter((_, at) => at % 2 === 1);
	assert.ok(
		ys.every((y) => y === 48.5 || y === 51.5),
		`${ys}`,
	);
	assert.equal(outline([], 100, 100), "");
});
