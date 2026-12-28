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
import { pose } from "../contract.ts";

let folder: string;
afterEach(() => removeFake(folder));

// The last two points, the ankles, less sure than what is drawn.
const points = Array.from({ length: 17 }, (_, at) => [0.4 + at / 100, 0.1 + at / 20, at < 15 ? 0.9 : 0.2]);
const RESULT = { kind: "poses", things: [{ score: 0.93, box: [0.4, 0.1, 0.2, 0.8], points }] };

it("draws what was found", async () => {
	const t = 1797690000000;
	// The program does several things at once: the newest result is another plugin's.
	const other = { kind: "boxes", things: [{ label: "chair", score: 0.7, box: [0, 0, 0.1, 0.1] }] };
	const lines = [RESULT, other].map((found, at) =>
		journalLine(t + at, lineOf({ src: "camera", t: t + at, ...found })),
	);
	folder = await fakeSsh({ answers: { SEES: lines.join("\n"), "0x1e60": "" } });
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(pose.Kind, { name: "Camera", input: { pi } }), pose.View);
	const figure = await page.screen.findByRole("img", { name: "Recognised: person 93 %" });
	// The ankles are too unsure to draw: 15 points, and the bones to them left out.
	assert.deepEqual([figure.querySelectorAll("circle").length, figure.querySelectorAll("line").length], [15, 14]);
});
