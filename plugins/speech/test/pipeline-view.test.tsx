// The pipeline's page in a real browser on a real server, its Raspberry Pi an `ssh` of the test's own: turns from the
// journal, an earlier one looked at again, and one as it happens.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { within } from "@testing-library/dom";
import { earlierTalk } from "../../../scripts/demo-talk.mjs";
import { PiKind } from "../../raspi/contract.ts";
import { type Fake, fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { PipelineKind, PipelineView } from "../contract.ts";

let folder: string;
afterEach(() => removeFake(folder));

async function pipelinePage(fake: Fake): Promise<ComponentPage> {
	folder = await fakeSsh(fake);
	const page = await componentPage({ as: "owner" });
	const input = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
	const pi = await page.make(PiKind, { name: "Pi", input });
	page.show(await page.make(PipelineKind, { name: "Pipeline", input: { pi } }), PipelineView);
	return page;
}
const stage = (page: ComponentPage, name: string) => within(page.screen.getByRole("listitem", { name }));

it("shows the latest turn, and an earlier one when it is picked", async () => {
	const page = await pipelinePage({ answers: { TALKS: earlierTalk(1797690000000).join("\n") } });
	await page.screen.findByText("Latest turn");
	stage(page, "Speech to text").getByText("Set a timer for ten minutes.");
	stage(page, "Speech to text").getByText("Moonshine");
	stage(page, "Text to speech").getByText("1 of 1 made");
	stage(page, "Speaker").getByText("Kitchen speaker");
	stage(page, "Speaker").getByText("Ten minutes, starting now.");
	page.screen.getByText("usually 1.6 s (1 turn)");
	await page.user.click(page.screen.getByRole("button", { name: /Why is the sky blue/ }));
	await page.screen.findByText("Earlier turn");
	stage(page, "Speech to text").getByText("Why is the sky blue?");
	await page.user.click(page.screen.getByRole("button", { name: "Back to the latest" }));
	await page.screen.findByText("Latest turn");
});

it("follows a turn as it happens", async () => {
	const answers = { TALKS: earlierTalk(1797690000000).join("\n") };
	const page = await pipelinePage({ live: "plugins/speech/test/live-pi.mjs", answers });
	await page.screen.findByText("Live", undefined, { timeout: 10_000 });
	await stage(page, "Speech to text").findByText("Who are");
	assert.equal(page.screen.getByRole("listitem", { name: "Microphone" }).dataset.state, "working");
	await stage(page, "Speech to text").findByText("Who are you?", undefined, { timeout: 10_000 });
	assert.equal(page.screen.getByRole("listitem", { name: "Microphone" }).dataset.state, "done");
	assert.equal(page.screen.getByRole("listitem", { name: "Thinking" }).dataset.state, "working");
	assert.equal(page.screen.getAllByRole("button", { name: /Set a timer/ }).length, 1, "each turn is listed once");
});
