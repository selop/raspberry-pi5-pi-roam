// The view in a real browser on a real server. Its Raspberry Pi runs the starter's camera program (`--pretend`) and the plugin's own
// command, so a question goes the whole way and back.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { PiKind } from "../../raspi/contract.ts";
import { fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { CameraKind, CameraView } from "../contract.ts";

let folder: string;
afterEach(() => removeFake(folder));

async function open() {
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "pi5-camera", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(CameraKind, { name: "Camera", input: { pi } }), CameraView);
	return page;
}

it("asks the camera program, and shows what it answers", async () => {
	folder = await fakeSsh({
		live: "plugins/hailo-ask/test/live-pi.mjs",
		answers: { SEES: "" },
		runs: "pi5-camera.sock",
	});
	const { screen, user } = await open();
	await screen.findByText("Nobody asked anything yet.");
	const field = screen.getByRole("textbox", { name: "Your question" });
	await user.type(field, "Is the dog's tail wagging?");
	const ask = screen.getByRole<HTMLButtonElement>("button", { name: "Ask" });
	await waitFor(() => assert.equal(ask.disabled, false), { timeout: 15_000 });
	await user.click(ask);
	const answer = await screen.findByRole("article", { name: "Is the dog's tail wagging?" }, { timeout: 15_000 });
	assert.match(answer.textContent!, /Yes, a dog walks past the couch.*It also recognised: dog, couch/);
	await waitFor(() => assert.equal(screen.getByRole<HTMLInputElement>("textbox").value, ""));
});

it("says so when no camera program listens, and keeps the question", async () => {
	folder = await fakeSsh({ answers: { SEES: "" }, runs: "pi5-camera.sock" });
	const { screen, user } = await open();
	await screen.findByText(/camera program isn't running/);
	await user.type(screen.getByRole("textbox"), "Anyone?");
	await user.click(screen.getByRole("button", { name: "Ask" }));
	await screen.findByText(/doesn't take questions/);
	assert.equal(screen.getByRole<HTMLInputElement>("textbox").value, "Anyone?");
});
