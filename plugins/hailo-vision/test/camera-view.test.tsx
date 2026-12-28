// The camera's page in a real browser on a real server, its Raspberry Pi an `ssh` of the test's own: sessions from the
// journal, boxes arriving live, and the chip.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { within } from "@testing-library/dom";
import { PiKind } from "../../raspi/contract.ts";
import { type Fake, fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
import { CameraKind, CameraView } from "../contract.ts";
import { CHIP, lineOf, records } from "./sample.ts";

const START = 1797690000000;
const past = records(START).map((record) => journalLine(record.t as number, lineOf(record)));

let folder: string;
afterEach(() => removeFake(folder));

async function cameraPage(fake: Fake): Promise<ComponentPage> {
	folder = await fakeSsh(fake);
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(CameraKind, { name: "Camera", input: { pi } }), CameraView);
	return page;
}

it("shows the journal's sessions and the chip", async () => {
	const hailo = journalLine(START, "[HAILO] loaded YOLOv11m (HailoRT 5.5.0) in 9.2 s");
	const page = await cameraPage({ answers: { SEES: past.join("\n"), "[HAILO": hailo, "0x1e60": CHIP } });
	const sessions = within(await page.screen.findByRole("region", { name: "Sessions" }));
	await sessions.findByText("A dog lies next to a sofa.");
	sessions.getByText("There he lies.");
	page.screen.getByText("Last frame");
	// Its program stopped without an end: long over, not running.
	assert.ok(sessions.queryByText(/running/) === null, "not running");
	const chip = within(page.screen.getByRole("region", { name: "Hailo chip" }));
	await chip.findByText("HAILO10H");
	await chip.findByText("in use by see.py");
	await chip.findByText("loaded: YOLOv11m");
});

it("follows live boxes, and says what to check when the chip is gone", async () => {
	const boxes = {
		kind: "boxes",
		src: "live",
		t: START,
		things: [{ label: "cat", score: 0.9, box: [0, 0, 0.5, 0.5] }],
	};
	const page = await cameraPage({
		lines: [journalLine(START, lineOf(boxes))],
		answers: { SEES: "", "0x1e60": "hat \n" },
	});
	await page.screen.findByRole("img", { name: "Recognised: cat 90 %" });
	await page.screen.findByText(/No Hailo on the PCIe bus/);
});
