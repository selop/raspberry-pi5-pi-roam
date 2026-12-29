// The pipeline's page in a real browser on a real server, its Raspberry Pi an `ssh` of the test's own: turns from the
// journal, an earlier one looked at again, and one as it happens.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { earlierTalk } from "../../../scripts/demo-talk.mjs";
import { PiKind } from "../../raspi/contract.ts";
import { type Fake, fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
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
/** The words to be seen in the middle: the others are there already, but wait for their moment. */
const spoken = (page: ComponentPage) =>
	[...page.screen.getByRole("region", { name: "Speech" }).querySelectorAll("span[data-here]")]
		.map((word) => word.textContent.trim())
		.join(" ");
const stage = (page: ComponentPage, name: string) => within(page.screen.getByRole("listitem", { name }));

it("shows the latest turn, and an earlier one when it is picked", async () => {
	const page = await pipelinePage({ answers: { TALKS: earlierTalk(1797690000000).join("\n") } });
	await page.screen.findByText("Latest turn");
	stage(page, "Speech to text").getByText("Set a timer for ten minutes.");
	stage(page, "Speech to text").getByText("Moonshine");
	stage(page, "Thinking").getByText("asking the model");
	stage(page, "Text to speech").getByText("1 of 1 made");
	stage(page, "Speaker").getByText("Kitchen speaker");
	assert.equal(spoken(page), "Set a timer for ten minutes. Ten minutes, starting now.");
	page.screen.getByText("usually 2.4 s (1 turn)");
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
	// Loudness comes four times a second, and yet the picture moves with every frame, forwards.
	const wave = page.screen.getByRole("listitem", { name: "Microphone" }).querySelector("svg[preserveAspectRatio]")!;
	const lefts: number[] = [];
	// A turn is drawn a little behind its records, so it starts by waiting for them.
	await new Promise((resolve) => setTimeout(resolve, 600));
	for (const until = performance.now() + 800; performance.now() < until; ) {
		await new Promise(requestAnimationFrame);
		lefts.push(Number(wave.getAttribute("viewBox")!.split(" ")[0]));
	}
	const steps = lefts.slice(1).map((left, n) => left - lefts[n]!);
	assert.ok(steps.filter((step) => step > 0).length > steps.length * 0.9, `moves: ${steps}`);
	assert.ok(Math.min(...steps) >= 0, `never back: ${steps}`);
	const most = Math.max(...steps);
	assert.ok(lefts.length > 20 && most < 200, `no jumps: ${steps}`);
	await stage(page, "Speech to text").findByText("Who are you?", undefined, { timeout: 10_000 });
	assert.equal(page.screen.getByRole("listitem", { name: "Microphone" }).dataset.state, "done");
	assert.equal(page.screen.getByRole("listitem", { name: "Thinking" }).dataset.state, "working");
	// Its words come one by one.
	await page.screen.findByText("Hello", undefined, { timeout: 10_000 });
	const seen = new Set<string>();
	for (const until = performance.now() + 2500; performance.now() < until; ) {
		await new Promise(requestAnimationFrame);
		seen.add(spoken(page));
	}
	assert.ok(seen.has("Who are you? Hello") && seen.has("Who are you? Hello there, my"), [...seen].join(" | "));
	assert.equal([...seen].at(-1), "Who are you? Hello there, my friend.");
	assert.equal(page.screen.getAllByRole("button", { name: /Set a timer/ }).length, 1, "each turn is listed once");
});

it("keeps the order of lines written in the same millisecond", async () => {
	const at = 1797690000000;
	const line = (record: object, n: number) =>
		journalLine(at, `[TALKS] ${JSON.stringify({ t: at, ...record })}`, `${n}`);
	const lines = [{ kind: "start", by: "a typed line" }, { kind: "heard", text: "Hello?" }, { kind: "end" }].map(line);
	const page = await pipelinePage({ answers: { TALKS: lines.reverse().join("\n") } });
	await page.screen.findByText(/started by: a typed line/);
	stage(page, "Speech to text").getByText("Hello?");
	assert.equal(page.screen.queryByRole("region", { name: "Turns" }), null, "one turn, not two");
});

it("says what went wrong, in the stage where it did", async () => {
	const at = 1797690000000;
	const records = [
		{ kind: "start" },
		{ kind: "play", text: "Hello." },
		{ kind: "failed", stage: "speaker", text: "no Bluetooth speaker is connected" },
		{ kind: "end" },
	];
	const lines = records.map((record, n) => journalLine(at + n, `[TALKS] ${JSON.stringify({ t: at + n, ...record })}`));
	const page = await pipelinePage({ answers: { TALKS: lines.reverse().join("\n") } });
	await page.screen.findByText("no Bluetooth speaker is connected");
	assert.equal(page.screen.getByRole("listitem", { name: "Speaker" }).dataset.state, "failed");
	assert.equal(page.screen.getByRole("listitem", { name: "Thinking" }).dataset.state, "waiting");
});

it("scrolls a long answer along with the voice, by whole lines", async () => {
	const page = await pipelinePage({ live: "plugins/speech/test/long-pi.mjs", answers: { TALKS: "" } });
	await page.screen.findByText("story", { exact: false, selector: "[data-here]" }, { timeout: 10_000 });
	const word = () =>
		[...page.screen.getByRole("region", { name: "Speech" }).querySelectorAll<HTMLElement>("[data-here]")].at(-1)!;
	const view = word().closest("div")!;
	const line = Number.parseFloat(getComputedStyle(view).lineHeight);
	await waitFor(() => assert.ok(view.scrollTop > line * 1.5, `${view.scrollTop}`), { timeout: 15_000 });
	const [box, spoken] = [view.getBoundingClientRect(), word().getBoundingClientRect()];
	assert.ok(spoken.top >= box.top - 1 && spoken.bottom <= box.bottom + line, "the word that is spoken shows");
	assert.ok(Math.abs(view.clientHeight - 3 * line) < 2, `three lines: ${view.clientHeight} of ${line}`);
	await waitFor(() => {
		const off = view.scrollTop % line;
		assert.ok(Math.min(off, line - off) < 4, `whole lines: ${view.scrollTop} of ${line}`);
	});
});

it("makes the starter's assistant listen, and stops it", async () => {
	const live = "plugins/speech/test/starter-pi.mjs";
	const page = await pipelinePage({ live, answers: { TALKS: "" }, runs: "pi5-assistant.sock" });
	const talk = await page.screen.findByRole("button", { name: "Talk" });
	// It takes a moment to start, as on a Raspberry Pi: until then the button says so.
	await waitFor(
		async () => {
			await page.user.click(talk);
			await page.screen.findByRole("button", { name: "Stop" }, { timeout: 1500 });
		},
		{ timeout: 15_000 },
	);
	await stage(page, "Speech to text").findByText("Why is the sky blue?", undefined, { timeout: 10_000 });
	await page.user.click(page.screen.getByRole("button", { name: "Stop" }));
	await page.screen.findByText(/stopped/, undefined, { timeout: 5000 });
	await page.screen.findByRole("button", { name: "Talk" });
});

it("says so when no assistant takes the button", async () => {
	const page = await pipelinePage({ answers: { TALKS: "" }, runs: "pi5-assistant.sock" });
	await page.user.click(await page.screen.findByRole("button", { name: "Talk" }));
	await page.screen.findByText(/No assistant takes this button/);
});
