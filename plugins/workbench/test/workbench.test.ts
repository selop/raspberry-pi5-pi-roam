// The scene on a real start screen: a part leads to its plugin's thing, a missing one to its make, dragging turns it, and
// it stays out of a session's own composer.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { PiKind } from "../../raspi/contract.ts";
import { fakeSsh, removeFake, takeDown } from "../../raspi/test/fake-ssh.node.ts";

const plugins = ["raspi", "hailo-detection", "hailo-pose", "hailo-segmentation", "hailo-depth", "workbench"].map(
	(name) => fileURLToPath(new URL(`../../${name}`, import.meta.url)),
);

let folder: string | undefined;
let page: OpenedPage | undefined;
afterEach(async () => {
	await page?.close(context);
	if (folder !== undefined) await removeFake(folder);
	page = undefined;
	folder = undefined;
});

/** The start screen, one monitored Raspberry Pi in its place when `made`, reached by the fake `ssh` given; the monitor's id. */
async function start(made: boolean, ssh?: string): Promise<{ readonly page: OpenedPage; readonly pi: string }> {
	folder = ssh ?? (await fakeSsh());
	const opened = await openPage(
		{
			plugins,
			as: (server, ctx) => owner(server, ctx),
			viewport: DESKTOP,
			ownServer: "watches a made-up Raspberry Pi",
		},
		context,
	);
	page = opened;
	const { place, pi } = await opened.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		if (!made) return { place: workspace, pi: "" };
		const by = { kind: "person", person: opened.as.person } as const;
		const input = { host: "pi@pi5.local" };
		const { thing } = await makeThing(things, PiKind, { workspace, name: "Raspberry Pi 5", input, by }, ctx);
		return { place: workspace, pi: thing };
	}, context);
	await opened.open(`/-/~new/${place}?app=pi.coding.app`);
	await opened.browser.wait(
		`document.querySelector("[data-coding-start-composer] > [data-workbench] [data-piece=pi]")`,
	);
	return { page: opened, pi };
}

/** Clicks the middle of the Raspberry Pi's network socket: the picture itself, not its label. */
const SOCKET = `(() => {
	const svg = document.querySelector("[data-workbench] svg");
	const pieces = [...svg.querySelectorAll("[data-piece=pi]")];
	const last = pieces.at(-1).getBoundingClientRect();
	return { x: last.x + last.width / 2, y: last.y + last.height / 2 };
})()`;

it("opens the monitor from the picture, with how it is on the label", { skip: BROWSER_SKIP }, async () => {
	const { page, pi } = await start(true);
	const { browser } = page;
	await browser.wait(`document.querySelector("[data-workbench-part=pi]").textContent.includes("51.7 °C")`);
	// Once it came apart, nothing moves under the mouse.
	await browser.wait(`!document.getAnimations().some(({ playState }) => playState === "running")`);
	const { x, y } = await browser.evaluate<{ x: number; y: number }>(SOCKET);
	for (const type of ["mousePressed", "mouseReleased"])
		await browser.call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
	await browser.wait(`location.pathname.endsWith("/t/${pi}")`);
	await browser.wait(`document.querySelector("[data-raspi=online]")`);
});

it("offers to set up what is missing, the Hailo's use cases in a menu", { skip: BROWSER_SKIP }, async () => {
	const { page } = await start(false);
	const { browser } = page;
	await browser.wait(`!document.querySelector("[data-workbench-part=hat] button").disabled`);
	await browser.click("[data-workbench-part=hat] button");
	await browser.wait(`document.querySelectorAll("[role=menuitem]").length === 4`);
	await browser.escape();
	await browser.click("[data-workbench-part=pi] button");
	// The form at once: what `ssh` connects to is its first question.
	await browser.wait(`document.querySelector("[role=dialog]")?.textContent.includes("SSH host")`);
});

it("turns when dragged, and goes nowhere by it", { skip: BROWSER_SKIP }, async () => {
	const { page } = await start(true);
	const { browser } = page;
	const words = `document.querySelector("[data-workbench] svg text").getAttribute("transform")`;
	await browser.wait(`!document.querySelector("[data-workbench-part=pi] button")`);
	const [before, at] = [await browser.evaluate(words), await browser.evaluate<string>("location.href")];
	await browser.drag("[data-workbench] svg", 700, 200);
	assert.notEqual(await browser.evaluate(words), before);
	assert.equal(await browser.evaluate("location.href"), at);
});

it("leads from any page to the project the hardware is in", { skip: BROWSER_SKIP }, async () => {
	const { page } = await start(false);
	const { browser } = page;
	const WAY = "[data-title-bar] [data-workbench-way]";
	const path = async (): Promise<string> =>
		browser.evaluate(`new URL(document.querySelector("${WAY}").href).pathname`);
	await browser.wait(`document.querySelector("${WAY}")`);
	// None yet: the start screen.
	assert.match(await path(), /~new/);
	const projectFolder = await mkdtemp(join(tmpdir(), "workbench-"));
	const project = await page.server.host.root(async (ctx) => {
		const store = await thingsStore(page.server.host, ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const workspace = await store.makeWorkspace(
			{ kind: Project.name, workspace: store.pi, name: "blinkenlights", input: { folder: projectFolder }, by },
			ctx,
		);
		const things = await ctx.get(Things, {});
		await makeThing(things, PiKind, { workspace, name: "Raspberry Pi 5", input: { host: "pi@pi5.local" }, by }, ctx);
		return workspace;
	}, context);
	await page.open("/?app=pi.home.app");
	await browser.wait(`document.querySelector("${WAY}")?.href.includes("${project}")`);
	await browser.wait(`document.querySelector("${WAY} [data-level=good]")?.textContent === "52 °C"`);
	await browser.click(WAY);
	await browser.wait(`document.querySelector("[data-coding-project='${project}'] [data-workbench] [data-piece=pi]")`);
	await browser.wait(`document.querySelector("[data-workbench-part=pi]").textContent.includes("51.7 °C")`);
});

it("says in the title bar that the Raspberry Pi is unreachable", { skip: BROWSER_SKIP }, async () => {
	folder = await fakeSsh();
	await takeDown(folder);
	const { page } = await start(true, folder);
	await page.browser.wait(
		`document.querySelector("[data-workbench-way] [data-level=bad]")?.textContent === "Unreachable"`,
	);
});
