// The scene on a real start screen: a part leads to its plugin's thing, a missing one to its make, dragging turns it, and
// it stays out of a session's own composer.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { setTimeout } from "node:timers/promises";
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
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { detection } from "../../hailo-detection/contract.ts";
import { type PiId, PiKind } from "../../raspi/contract.ts";
import { fakeSsh, ranOn, removeFake, takeDown } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
import { CHIP } from "../../raspi/test/sight-sample.ts";
import { PipelineKind } from "../../speech/contract.ts";

const plugins = [
	"raspi",
	"hailo-detection",
	"hailo-pose",
	"hailo-segmentation",
	"hailo-depth",
	"speech",
	"workbench",
].map((name) => fileURLToPath(new URL(`../../${name}`, import.meta.url)));

let folder: string | undefined;
let page: OpenedPage | undefined;
afterEach(async () => {
	await page?.close(context);
	if (folder !== undefined) await removeFake(folder);
	page = undefined;
	folder = undefined;
});

/** The start screen, one monitored Raspberry Pi in its place when `made`, reached by the fake `ssh` given; the monitor's id. */
async function start(
	made: boolean,
	ssh?: string,
	watched = false,
): Promise<{ readonly page: OpenedPage; readonly pi: string }> {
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
		const input = { host: "pi@pi5.local", services: watched ? [{ name: "my-app", user: true }] : [] };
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

it("offers to set up what is missing, the Hailo's use cases in a list", { skip: BROWSER_SKIP }, async () => {
	const { page } = await start(false);
	const { browser } = page;
	await browser.wait(`!document.querySelector("[data-workbench-part=hat] button").disabled`);
	await browser.click("[data-workbench-part=hat] button");
	await browser.wait(`document.querySelectorAll("[data-workbench-choice]").length === 4`);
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
		await makeThing(things, PiKind, { workspace, name: "Blinky", input: { host: "pi@pi5.local" }, by }, ctx);
		return workspace;
	}, context);
	await page.open("/?app=pi.home.app");
	await browser.wait(`document.querySelector("${WAY}")?.href.includes("${project}")`);
	await browser.wait(`document.querySelector("${WAY} [data-level=good]")?.textContent === "52 °C"`);
	// By its model, whatever the monitor is called, in the middle of the window.
	assert.match(await browser.evaluate<string>(`document.querySelector("${WAY}").textContent`), /^Raspberry Pi 5/);
	const { x, width } = await browser.box(WAY);
	assert.ok(Math.abs(x + width / 2 - DESKTOP.width / 2) < 1, "centred");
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

/** What the starter's camera program said on a Raspberry Pi with all four use cases and a vision model. */
const LOADED =
	"[HAILO] loaded yolov11m_h10 + yolov8s_pose_h10 + yolov5n_seg_h10 + scdepthv3 + Qwen3-VL-2B-Instruct (HailoRT 5.5.0) in 9.8 s";

/** The start screen with a camera on the monitored Raspberry Pi, whose chip answers `chip`. */
async function withCamera(chip: string, watched = true): Promise<OpenedPage> {
	const ssh = await fakeSsh({ answers: { SEES: "", "[HAILO": journalLine(1798487666000, LOADED), "0x1e60": chip } });
	const { page, pi } = await start(true, ssh, watched);
	await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const by = { kind: "person", person: page.as.person } as const;
		await makeThing(things, detection.Kind, { workspace, name: "Camera", input: { pi: pi as PiId }, by }, ctx);
	}, context);
	return page;
}

it("shows what is on the Hailo chip and how full its memory is", { skip: BROWSER_SKIP }, async () => {
	const { browser } = await withCamera(CHIP);
	await browser.wait(`document.querySelector("[data-workbench-load]")`);
	const label = await browser.evaluate<string>(`document.querySelector("[data-workbench-load]").innerText`);
	assert.deepEqual(label.split("\n"), ["Qwen3-VL-2B", "+ 4 models · 4.7 of 7.6 GB"]);
	// Its name is on its plate, too.
	await browser.wait(
		`[...document.querySelectorAll("[data-piece=hat] text")].some((words) => words.textContent === "Qwen3-VL-2B")`,
	);
	await browser.click("[data-workbench-part=hat] button");
	await browser.wait(`document.querySelector("[data-workbench-models]")`);
	const models = `[...document.querySelectorAll("[data-workbench-models] li")].map((each) => each.textContent)`;
	assert.deepEqual(await browser.evaluate(models), [
		"yolov11m",
		"yolov8s_pose",
		"yolov5n_seg",
		"scdepthv3",
		"Qwen3-VL-2B",
	]);
});

it("turns a use case on from the HAT, after asking whom to stop", { skip: BROWSER_SKIP }, async () => {
	const { browser } = await withCamera(CHIP);
	await browser.wait(`document.querySelector("[data-workbench-load]")`);
	await browser.click("[data-workbench-part=hat] button");
	const pose = "[data-workbench-choice=pose] [data-use-case]";
	await browser.wait(`document.querySelector("${pose} [role=switch][aria-checked=false]") !== null`);
	assert.equal(await browser.evaluate(`document.querySelectorAll("[data-use-case] button").length`), 4);
	await browser.click(`${pose} button`);
	await browser.wait(`document.body.textContent.includes("Stop my-agent?")`);
	assert.equal(await browser.evaluate(`document.querySelectorAll("[data-workbench-choice]").length`), 4, "still open");
	const confirm = `[...document.querySelectorAll("button")].find((each) => each.textContent === "Stop and turn on")`;
	await browser.evaluate(`${confirm}.click()`);
	while (!(await ranOn(folder!)).includes("--task pose")) await setTimeout(50);
	await browser.wait(`!document.body.textContent.includes("Stop my-agent?")`);
});

it("doesn't believe a program that is gone", { skip: BROWSER_SKIP }, async () => {
	const { browser } = await withCamera(CHIP.replace(/user .*\n/, "").replace(/memory \d+/, "memory 700000"));
	await browser.wait(`document.querySelector("[data-workbench-load]")`);
	const label = await browser.evaluate<string>(`document.querySelector("[data-workbench-load]").innerText`);
	assert.deepEqual(label.split("\n"), ["No model loaded", "0.7 of 7.6 GB"]);
});

it("claims no models it wasn't told of", { skip: BROWSER_SKIP }, async () => {
	const { browser } = await withCamera(CHIP, false);
	await browser.wait(`document.querySelector("[data-workbench-load]")`);
	const label = await browser.evaluate<string>(`document.querySelector("[data-workbench-load]").innerText`);
	assert.deepEqual(label.split("\n"), ["Hailo-10H", "4.7 of 7.6 GB"]);
});

it("fits a phone: everything in sight, and a turn opens no drawer", { skip: BROWSER_SKIP }, async () => {
	const { browser } = await withCamera(CHIP);
	// What a browser's own bars leave of an iPhone's screen.
	await browser.size({ ...PHONE, height: 664 });
	await browser.reload();
	await browser.wait(`document.querySelector("[data-compact] [data-workbench-load]")`);
	await browser.wait(`!document.getAnimations().some(({ playState }) => playState === "running")`);
	const box = (of: string) => browser.box(of);
	const [scene, field] = [await box("[data-workbench] [data-piece]"), await box("[data-composer-field]")];
	assert.ok(scene.y >= 0 && field.y + field.height <= 664, "the message field is in sight");
	const tops = `new Set([...document.querySelectorAll("[data-workbench-part]")].map((each) => each.getBoundingClientRect().top)).size`;
	assert.equal(await browser.evaluate(tops), 1, "the labels stand in one row");
	assert.equal(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
	const words = `document.querySelector("[data-workbench] svg text").getAttribute("transform")`;
	const before = await browser.evaluate(words);
	// Closed, it stays in the page, hidden.
	const drawer = `[...document.querySelectorAll("[role=dialog]")].every((each) => !each.checkVisibility())`;
	await browser.swipe(120, 200, 320, 204);
	assert.notEqual(await browser.evaluate(words), before);
	assert.equal(await browser.evaluate(drawer), true, "no drawer");
});

it("says how fast the fan turns and what the supply gives", { skip: BROWSER_SKIP }, async () => {
	const state = (part: string) => `document.querySelector("[data-workbench-part=${part}]").textContent`;
	const { browser } = (await start(true)).page;
	await browser.wait(`${state("cooler")}.includes("2,489 rpm")`);
	assert.match(await browser.evaluate<string>(state("supply")), /5\.08 V · 5 A$/);
});

it("tells a fan standing still from none, and a supply too weak", { skip: BROWSER_SKIP }, async () => {
	const state = (part: string) => `document.querySelector("[data-workbench-part=${part}]").textContent`;
	const over = { fan: "0", volt: "     EXT5V_V volt(24)=4.62000000V", supply: "3000" };
	const { browser } = (await start(true, await fakeSsh({ over }))).page;
	await browser.wait(`${state("cooler")}.endsWith("Idle")`);
	assert.match(await browser.evaluate<string>(state("supply")), /Low power · 4\.62 V · 3 A$/);
});

it(
	"leads from the microphone to the speech pipeline, and says when it is recording",
	{ skip: BROWSER_SKIP },
	async () => {
		const { page, pi } = await start(true);
		const { browser } = page;
		const mic = "[data-workbench-part=microphone]";
		await browser.wait(`document.querySelector("${mic} [data-status=online]")`);
		assert.match(
			await browser.evaluate<string>(`document.querySelector("${mic}").textContent`),
			/Set up: Speech Pipeline$/,
		);
		const pipeline = await page.server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const workspace = await things.pi({}, ctx);
			const by = { kind: "person", person: page.as.person } as const;
			const input = { pi: pi as PiId };
			return (await makeThing(things, PipelineKind, { workspace, name: "Assistant", input, by }, ctx)).thing;
		}, context);
		await browser.wait(`document.querySelector("${mic} a")`);
		await browser.click(`${mic} a`);
		await browser.wait(`location.pathname.endsWith("/t/${pipeline}")`);
	},
);

it("draws what isn't connected as a shadow, and says so", { skip: BROWSER_SKIP }, async () => {
	const ssh = await fakeSsh({ over: { hat: "", hailo: "no", "camera 0": "", fan: "", microphone: "" } });
	const { browser } = (await start(true, ssh)).page;
	await browser.wait(`document.querySelector("[data-workbench] svg").dataset.gone === "hat camera cooler microphone"`);
	const state = (part: string) =>
		browser.evaluate<string>(`document.querySelector("[data-workbench-part=${part}]").textContent`);
	assert.match(await state("hat"), /Not connected$/);
	assert.match(await state("camera"), /Not connected$/);
	assert.match(await state("cooler"), /No fan found$/);
	assert.match(await state("microphone"), /Not connected$/);
	const opacity = (piece: string) =>
		browser.evaluate<string>(`getComputedStyle(document.querySelector("[data-piece=${piece}]")).opacity`);
	assert.equal(await opacity("pi"), "1");
	for (const piece of ["hat", "hat-cable", "screw", "camera", "camera-cable", "cooler", "microphone"])
		assert.notEqual(await opacity(piece), "1");
});

it("shows a display on a ribbon cable, and that it is off", { skip: BROWSER_SKIP }, async () => {
	const ssh = await fakeSsh({ over: { display: "DSI-2 800x480 off touch" } });
	const { page, pi } = await start(true, ssh);
	const { browser } = page;
	const label = "[data-workbench-part=display]";
	await browser.wait(`document.querySelector("[data-display=off] ${label} a")`);
	assert.equal(
		await browser.evaluate(`document.querySelector("${label}").innerText.replace(/\\s*\\n\\s*/, "|")`),
		"Touch display|Off · 800 × 480",
	);
	await browser.wait(`document.querySelector("[data-piece=display-cable]")`);
	// The labels stay where their lines end, though the picture is taller.
	const { y, height } = await browser.box("[data-workbench-part=hat]");
	const end = await browser.evaluate<number>(`(() => {
		const lead = document.querySelector("[data-lead=hat]");
		return lead.getPointAtLength(lead.getTotalLength()).matrixTransform(lead.getScreenCTM()).y;
	})()`);
	assert.ok(Math.abs(y + height / 2 - end) < 2, `${y + height / 2} beside ${end}`);
	await browser.click(`${label} a`);
	await browser.wait(`location.pathname.endsWith("/t/${pi}")`);
});

it("draws no display where there is only a monitor", { skip: BROWSER_SKIP }, async () => {
	const ssh = await fakeSsh({ over: { display: "HDMI-A-1 1920x1080 on plain" } });
	const { browser } = (await start(true, ssh)).page;
	await browser.wait(`document.querySelector("[data-workbench-part=pi]").textContent.includes("51.7 °C")`);
	assert.equal(
		await browser.evaluate(`document.querySelector("[data-piece=display], [data-workbench-part=display]")`),
		null,
	);
});

it("keeps one layout in any window, and one button for apart and together", { skip: BROWSER_SKIP }, async () => {
	const { browser } = (await start(true)).page;
	await browser.wait(`document.querySelector("[data-workbench-part=display]")`);
	for (const height of [640, 680, 700, 720, 760]) {
		await browser.size({ ...DESKTOP, height });
		// Counted over a while: a layout that undoes itself changes again and again.
		const changes = await browser.evaluate<number>(`new Promise((done) => {
			let count = 0;
			const watch = new MutationObserver((all) => { count += all.length; });
			watch.observe(document.querySelector("[data-workbench] section"), { attributes: true, attributeFilter: ["data-compact"] });
			setTimeout(() => { watch.disconnect(); done(count); }, 400);
		})`);
		assert.ok(changes <= 1, `${changes} changes at ${height}`);
	}
	await browser.size(DESKTOP);
	const button = `[...document.querySelectorAll("[data-workbench] button")].at(-1)`;
	await browser.wait(`${button}.textContent === "Put together"`);
	await browser.evaluate(`${button}.click()`);
	await browser.wait(`${button}.textContent === "Take apart"`);
});
