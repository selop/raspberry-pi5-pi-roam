// The Pi's page in a real browser on a real server, its Pi an `ssh` of the test's own: the numbers, the log, a restart
// asked first, and the settings' form.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { PiKind, PiView } from "../contract.ts";
import { fakeSsh, ranOn, removeFake } from "./fake-ssh.node.ts";

let folder: string;
afterEach(() => removeFake(folder));

async function piPage(): Promise<ComponentPage> {
	folder = await fakeSsh();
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
