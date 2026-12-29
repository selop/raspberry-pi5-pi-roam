// The agent's steps on a real page: a run's line keeps its height and its words and stands on a trace, the steps view's
// chips hang on one trace without a gap, a failed one is marked, and with forced colours the icons are Pi Roam's.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
// The tests' own way to choose a session's model, which `/v1/testing` doesn't export.
import { agentModel } from "../../../node_modules/@earendil-works/pi-roam/dist/src/api/v1/testing/test-harness.js";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const COMPOSER = "[data-coding-session] [data-message]";
const LINE = "[data-transcript-activity]";

/** A run's line: its height, the words in front, its pads, and the trace from the words to the time. */
const LINE_LOOK = `(() => {
	const line = document.querySelector(${JSON.stringify(LINE)});
	const item = line.querySelector("[data-current]");
	const drawn = (element, pseudo) => getComputedStyle(element, pseudo).backgroundImage.includes("gradient");
	return {
		height: line.offsetHeight,
		words: item.textContent,
		whole: item.scrollHeight <= item.offsetHeight,
		pads: [drawn(line, "::after"), drawn(line.lastElementChild, "::before")],
		trace: parseFloat(getComputedStyle(item, "::after").width) > 100 && drawn(item, "::after"),
	};
})()`;

/** The steps view: each chip's size, whether each step's trace starts at its chip and ends at the next, the edges. */
const STEPS_LOOK = `(() => {
	const steps = [...document.querySelectorAll("[data-transcript-step]")];
	const chips = steps.map((step) => step.querySelector("svg"));
	const boxes = chips.map((chip) => chip.getBoundingClientRect());
	return {
		sizes: boxes.map((box) => [box.width, box.height]),
		joined: steps.slice(0, -1).every((step, index) => {
			const trace = getComputedStyle(step, "::before");
			const top = step.getBoundingClientRect().top + parseFloat(trace.top);
			return Math.abs(top - boxes[index].bottom) < 1 && Math.abs(top + parseFloat(trace.height) - boxes[index + 1].top) < 1;
		}),
		marked: chips.map((chip) => getComputedStyle(chip).backgroundImage.startsWith("radial-gradient")),
	};
})()`;

it("draws the agent's steps as chips on a trace", { skip: BROWSER_SKIP }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "steps-"));
	const page = await openPage(
		{
			plugins: [TEST_MODEL_PROVIDER, PLUGIN],
			as: (server, ctx) => owner(server, ctx),
			viewport: DESKTOP,
		},
		context,
	);
	const { browser } = page;
	try {
		const url = await page.server.host.root(async (ctx) => {
			const store = await thingsStore(page.server.host, ctx);
			const one = await ctx.get(OneThing, { kind: ThisDevice.name });
			const machine = await until(one.thing, (thing) => thing !== "", ctx);
			const by = { kind: "person", person: page.as.person } as const;
			const project = await store.makeWorkspace(
				{ kind: Project.name, workspace: store.pi, name: "blinkenlights", input: { folder }, by },
				ctx,
			);
			const script = [
				callAnswer("bash", { command: "echo one" }),
				callAnswer("bash", { command: "exit 3" }),
				callAnswer("bash", { command: "echo three" }),
				"All three ran.",
			];
			const provider = await testModelProvider(page.server, { workspace: store.pi, by: page.as, script }, ctx);
			const session = await store.makeWorkspace(
				{
					kind: SessionWorkspace.name,
					workspace: project,
					name: "Three steps",
					input: { location: { kind: "folder", location: { machine, folder } } },
					by,
				},
				ctx,
			);
			const model = { provider, model: "faux-1" as ModelId, thinking: "off" } as const;
			await agentModel(page.server, sessionOf(session), model, ctx);
			return `/w/${store.pi}/${project}/${session}?app=pi.coding.app`;
		}, context);
		await page.open(url);
		await browser.wait(`document.querySelector(${JSON.stringify(COMPOSER)})`);
		await browser.type(COMPOSER, "Run them.");
		await browser.click("[data-coding-session] [data-composer-send]");
		await browser.wait(`document.body.textContent.includes("All three ran.")`);
		await browser.wait(`document.querySelector(${JSON.stringify(`${LINE}[data-value="done"]`)})`);
		assert.deepEqual(await browser.evaluate(LINE_LOOK), {
			height: 40,
			words: "Ran 3 commands, 3 steps, 1 failed",
			whole: true,
			pads: [true, true],
			trace: true,
		});
		await browser.click(LINE);
		await browser.wait(`document.querySelectorAll("[data-transcript-step]").length === 3`);
		assert.deepEqual(await browser.evaluate(STEPS_LOOK), {
			sizes: [
				[24, 18],
				[24, 18],
				[24, 18],
			],
			joined: true,
			marked: [false, true, false],
		});
		await browser.call("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
		assert.deepEqual(
			await browser.evaluate(
				`(({ width, backgroundImage }) => [width, backgroundImage])(getComputedStyle(document.querySelector("[data-transcript-step] svg")))`,
			),
			["16px", "none"],
		);
		await browser.call("Emulation.setEmulatedMedia", { features: [] });
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
