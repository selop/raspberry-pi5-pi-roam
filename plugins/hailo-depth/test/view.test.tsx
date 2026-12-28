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
	const line = journalLine(t, lineOf({ src: "camera", t, ...RESULT }));
	folder = await fakeSsh({ answers: { SEES: line, "0x1e60": "" } });
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(depth.Kind, { name: "Camera", input: { pi } }), depth.View);
	const map = await page.screen.findByRole("img", { name: /How far things are/ });
	assert.deepEqual(
		[...map.querySelectorAll("rect")].map((cell) => cell.getAttribute("opacity")),
		["1", "0"],
	);
});
