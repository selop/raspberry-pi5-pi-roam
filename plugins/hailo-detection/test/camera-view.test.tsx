// The camera's page in a real browser on a real server, its Raspberry Pi an `ssh` of the test's own: sessions from the
// journal, boxes arriving live, and the chip.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { PiKind } from "../../raspi/contract.ts";
import { type Fake, fakeSsh, ranOn, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
import { CHIP, lineOf, records } from "../../raspi/test/sight-sample.ts";
import { detection } from "../contract.ts";

const { Kind, View } = detection;

const START = 1797690000000;
const past = records(START).map((record) => journalLine(record.t as number, lineOf(record)));

let folder: string;
afterEach(() => removeFake(folder));

async function cameraPage(fake: Fake): Promise<ComponentPage> {
	folder = await fakeSsh(fake);
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(Kind, { name: "Camera", input: { pi } }), View);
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
	await chip.findByText("in use by camera.py");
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

it("stays live while the program says that nothing changes", async () => {
	const page = await cameraPage({
		live: "plugins/hailo-detection/test/still-pi.mjs",
		answers: { SEES: past.join("\n"), "0x1e60": "" },
	});
	await page.screen.findByText("Now");
	assert.equal(page.screen.getAllByRole("img", { name: "Recognised: dog 86 %" }).length, 2, "and its thumbnail");
});

it("shows what the live file says while the journal says nothing new", async () => {
	const page = await cameraPage({
		live: "plugins/hailo-detection/test/fast-pi.mjs",
		answers: { SEES: past.join("\n"), "0x1e60": "" },
	});
	await page.screen.findByRole("img", { name: "Recognised: cat 91 %" });
	page.screen.getByText(/A preview of 1 × 1 pixels/);
});

it("is turned on with a toggle, which names who has to stop for it", async () => {
	const page = await cameraPage({ answers: { SEES: "", "0x1e60": CHIP } });
	await page.screen.findByText("Off: my-agent uses the chip");
	(await page.screen.findByRole("switch", { name: "Object detection", checked: false })).click();
	const dialog = await page.screen.findByRole("dialog", { name: "Stop my-agent?" });
	await waitFor(() => {
		const { left, right, top, bottom } = dialog.getBoundingClientRect();
		assert.ok(Math.abs(left + right - innerWidth) < 4 && Math.abs(top + bottom - innerHeight) < 4, "in the middle");
	});
	assert.ok(!(await ranOn(folder)).includes("agreed="), "nothing happens before the answer");
	page.screen.getByRole("button", { name: "Stop and turn on" }).click();
	while (!(await ranOn(folder)).includes("--task detection")) await new Promise((done) => setTimeout(done, 50));
});

it("is turned off again, and says who gets the chip back", async () => {
	const over = { program: "active --task detection --pretend", holder: "user pi5-camera python3 camera.py" };
	const page = await cameraPage({ over, answers: { SEES: "", "0x1e60": CHIP } });
	await page.screen.findByText("On, nothing recognised yet · made up");
	(await page.screen.findByRole("switch", { name: "Object detection", checked: true })).click();
	while (!(await ranOn(folder)).includes("back stood-aside")) await new Promise((done) => setTimeout(done, 50));
});

it("deletes the history after asking, and leaves the last frame", async () => {
	const page = await cameraPage({ answers: { SEES: past.join("\n"), "0x1e60": CHIP } });
	await page.screen.findByText("A dog lies next to a sofa.");
	page.screen.getByRole("button", { name: "Delete history" }).click();
	const dialog = within(await page.screen.findByRole("dialog", { name: "Delete this history?" }));
	page.screen.getByText("A dog lies next to a sofa.");
	dialog.getByRole("button", { name: "Delete" }).click();
	await page.screen.findByText(/Nothing here yet/);
	await waitFor(() => assert.equal(page.screen.queryByRole("dialog"), null));
	assert.equal(page.screen.queryByRole("button", { name: "Delete history" }), null, "nothing left to delete");
	page.screen.getByRole("img", { name: "Recognised: dog 86 %" });
});
