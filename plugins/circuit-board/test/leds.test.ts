// The LEDs on a real page: each state's colour and name in the sidebar, the amber one from a session's own question
// until it is answered, and still for who wants no motion.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Attention,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	Question,
	Request,
	sessionOf,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { OneThing, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { ReadAt, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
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

/** Pi with a project of sessions: one with a model to work, one idle, one unread, one failed. */
async function seed(page: OpenedPage) {
	const folder = await mkdtemp(join(tmpdir(), "leds-"));
	return page.server.host.root(async (ctx) => {
		const store = await thingsStore(page.server.host, ctx);
		const things = await ctx.get(Things, {});
		const one = await ctx.get(OneThing, { kind: ThisDevice.name });
		const machine = await until(one.thing, (thing) => thing !== "", ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const project = await store.makeWorkspace(
			{ kind: Project.name, workspace: store.pi, name: "blinkenlights", input: { folder }, by },
			ctx,
		);
		const make = (name: string) =>
			store.makeWorkspace(
				{
					kind: SessionWorkspace.name,
					workspace: project,
					name,
					input: { location: { kind: "folder", location: { machine, folder } } },
					by,
				},
				ctx,
			);
		const idle = await make("Idle");
		const unread = await make("Unread");
		const failed = await make("Failed");
		const asks = await make("Asks");
		const provider = await testModelProvider(
			page.server,
			{
				workspace: store.pi,
				by: page.as,
				script: [callAnswer("bash", { command: "sleep 100" })],
			},
			ctx,
		);
		await agentModel(page.server, sessionOf(asks), { provider, model: "faux-1" as ModelId, thinking: "off" }, ctx);
		const facts = (row: WorkspaceId, attention: Attention, summary: { reason?: string; answeredAt: number }) =>
			setRowFacts(
				things,
				SessionWorkspace,
				{
					row,
					touchedAt: 1 as EpochMs,
					attention,
					summary: {
						run: attention === "failed" ? "failed" : "idle",
						busy: 0,
						main: ROOT_MAIN,
						...summary,
						answeredAt: summary.answeredAt as EpochMs,
					},
				},
				ctx,
			);
		await store.setMark({ person: page.as.person, workspace: unread, row: unread, mark: ReadAt.name, value: 1 }, ctx);
		await facts(unread, "none", { answeredAt: 2 });
		await facts(failed, "failed", { reason: "model_error", answeredAt: 0 });
		return { pi: store.pi, project, idle, unread, failed, asks };
	}, context);
}

/** A row's LED as drawn, `null` for none: its colour, whether it blinks, its name; what shows inside it, and its row's time. */
const ledOf = (session: WorkspaceId) => `(() => {
	const row = document.querySelector('[data-coding-row="${session}"]');
	const slot = row.parentElement.querySelector("[data-coding-status]");
	const mark = slot.firstElementChild ?? slot;
	const lens = getComputedStyle(mark, "::after");
	const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	const led = getComputedStyle(mark).getPropertyValue("--led").trim();
	return {
		led: lens.content === "none" ? null : ["green", "amber", "red", "blue"].find((name) => color("--led-" + name) === led),
		blinks: lens.content !== "none" && lens.animationName !== "none",
		name: mark.getAttribute("aria-label"),
		inside: [...mark.children].filter((part) => getComputedStyle(part).display !== "none").length,
		time: slot.nextElementSibling.getBoundingClientRect().width > 1,
	};
})()`;

/** The accessible names of the page's links. */
async function linkNames(page: OpenedPage): Promise<readonly string[]> {
	const { nodes } = (await page.browser.call("Accessibility.getFullAXTree")) as {
		nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
	};
	return nodes.filter((node) => !node.ignored && node.role?.value === "link").map((node) => node.name?.value ?? "");
}

it("shows each session's state as an LED, amber while it waits for an answer", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage(
		{
			plugins: [TEST_MODEL_PROVIDER, PLUGIN],
			as: (server, ctx) => owner(server, ctx),
			viewport: DESKTOP,
			ownServer: "a session's worker runs a command to the end",
		},
		context,
	);
	const { browser } = page;
	try {
		const { pi, project, idle, unread, failed, asks } = await seed(page);
		await page.open(`/w/${pi}/${project}/${asks}?app=pi.coding.app`);
		await browser.wait(`document.querySelector(${JSON.stringify(COMPOSER)})`);
		await browser.wait(`document.querySelector('[data-coding-row="${failed}"]')`);
		const led = (session: WorkspaceId) => browser.evaluate(ledOf(session));

		assert.deepEqual(await led(idle), {
			led: null,
			blinks: false,
			name: null,
			inside: 0,
			time: true,
		});
		assert.deepEqual(await led(unread), {
			led: "blue",
			blinks: false,
			name: "Unread",
			inside: 0,
			time: false,
		});
		assert.deepEqual(await led(failed), {
			led: "red",
			blinks: false,
			name: "Failed: The model's answer failed",
			inside: 0,
			time: false,
		});
		assert.ok((await linkNames(page)).every((name) => !name.includes("needs your answer")));

		// The agent works and asks: what it needs of the person shows over its work.
		await browser.type(COMPOSER, "Which fan curve?");
		await browser.click("[data-coding-session] [data-composer-send]");
		await browser.wait(`${ledOf(asks)}.led === "green"`);
		const input = { question: "Quiet or cool?" };
		const request = await agentAsks(page.server.host, sessionOf(asks), Question, { input, why: "" }, context);
		await browser.wait(`${ledOf(asks)}.led === "amber"`);
		assert.deepEqual(await led(asks), {
			led: "amber",
			blinks: false,
			name: "Working",
			inside: 0,
			time: false,
		});
		assert.ok((await linkNames(page)).some((name) => /^Asks\s?, needs your answer$/.test(name)));

		// Answered: it only works, and blinks; not for who wants no motion.
		await page.server.host.root(
			async (ctx) => {
				const asked = withTicks(await ctx.get(Request, { request }), "respond");
				await asked!.answer({ answer: { text: "Quiet" } }, ctx);
			},
			context,
			{ principal: page.as },
		);
		await browser.wait(`${ledOf(asks)}.led === "green"`);
		assert.deepEqual(await led(asks), {
			led: "green",
			blinks: true,
			name: "Working",
			inside: 0,
			time: false,
		});
		assert.ok((await linkNames(page)).every((name) => !name.includes("needs your answer")));
		await browser.call("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "reduce" }],
		});
		await browser.wait(`${ledOf(asks)}.led === "green" && !${ledOf(asks)}.blinks`);
	} finally {
		await page.close(context);
	}
});
