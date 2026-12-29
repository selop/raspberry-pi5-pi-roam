// The plugin's own picture in a real browser on a real server, its Raspberry Pi an `ssh` of the test's own. What all use cases share is
// tested with object detection.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { PiKind } from "../../raspi/contract.ts";
import { fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
import { lineOf } from "../../raspi/test/sight-sample.ts";
import { depth } from "../contract.ts";

let folder: string;
afterEach(() => removeFake(folder));

const RESULT = { kind: "depth", columns: 2, rows: 1, cells: "00ff" };

it("draws what was found", async () => {
	const t = 1797690000000;
	// The program does several things at once: the newest result is another plugin's.
	const other = { kind: "boxes", things: [{ label: "chair", score: 0.7, box: [0, 0, 0.1, 0.1] }] };
	const lines = [RESULT, other].map((found, at) =>
		journalLine(t + at, lineOf({ src: "camera", t: t + at, ...found })),
	);
	const seen = { src: "camera", t, columns: 2, rows: 1, pixels: "f00abc" };
	const preview = journalLine(t, `[PREVIEW] ${JSON.stringify(seen)}`);
	folder = await fakeSsh({ answers: { SEES: lines.join("\n"), PREVIEW: preview, "0x1e60": "" } });
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(depth.Kind, { name: "Camera", input: { pi } }), depth.View);
	const map = await page.screen.findByRole("img", { name: /How far things are/ });
	assert.deepEqual(
		[...map.querySelectorAll("rect")].map((cell) => cell.getAttribute("opacity")),
		["1", "0"],
	);
	await page.screen.findByText(/A preview of 2 × 1 pixels/);
	const pixels = map.querySelector("canvas")!.getContext("2d")!.getImageData(0, 0, 2, 1).data;
	assert.deepEqual([...pixels], [255, 0, 0, 255, 170, 187, 204, 255]);
});
