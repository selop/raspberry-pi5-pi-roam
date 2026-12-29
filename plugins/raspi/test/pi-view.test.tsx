// The Pi's page in a real browser on a real server, its Pi an `ssh` of the test's own: the numbers, the log, a restart
// asked first, and the settings' form.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { PiKind, PiView } from "../contract.ts";
import { type Fake, fakeSsh, ranOn, removeFake } from "./fake-ssh.node.ts";

let folder: string;
afterEach(() => removeFake(folder));

async function piPage(fake: Fake = {}): Promise<ComponentPage> {
	folder = await fakeSsh(fake);
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	page.show(await page.make(PiKind, { name: "Pi", input }), PiView);
	// The second and last sample, with everything a press could move.
	await page.screen.findByText("5.7 %");
	await page.screen.findByText("hello from the Pi");
	await page.loaded();
	return page;
}

it("shows the numbers and the log", async () => {
	const page = await piPage();
	page.screen.getByText("Online");
	page.screen.getByText("51.7 °C");
	page.screen.getByText("5.08 V");
	page.screen.getByText(/imx708 · 4608 × 2592/);
	page.screen.getByText("in use by camera.py");
	page.screen.getByText("raspi · Raspberry Pi 5 Model B Rev 1.1");
});

it("asks before it restarts a service", async () => {
	const page = await piPage();
	await page.user.click(await page.screen.findByRole("button", { name: "Restart my-app" }));
	await page.screen.findByText("Restart my-app?");
	assert.equal(await ranOn(folder), "");
	await page.user.click(page.screen.getByRole("button", { name: "Restart" }));
	await waitFor(async () => assert.match(await ranOn(folder), /restart 'my-app'/));
});

it("turns a use case on beside those that run, one switch at a time", async () => {
	const over = { program: "active --task pose --pretend", holder: "user pi5-camera python3 camera.py" };
	const page = await piPage({ over });
	const list = within(await page.screen.findByRole("region", { name: "Vision use cases" }));
	const row = (name: string) => within(list.getByRole("listitem", { name }));
	row("Pose estimation").getByText("On · made up");
	row("Pose estimation").getByRole("button", { name: "Deactivate" });
	await page.user.click(row("Depth estimation").getByRole("button", { name: "Activate" }));
	await row("Depth estimation").findByText("Switching…");
	await waitFor(async () => assert.match(await ranOn(folder), /--task pose,depth/));
	// The samples here have ended: what was switched isn't confirmed, so nothing else may switch yet.
	assert.equal(row("Object detection").getByRole<HTMLButtonElement>("button", { name: "Activate" }).disabled, true);
	assert.doesNotMatch(await ranOn(folder), /--task pose,detection/);
});
