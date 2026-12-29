// Records each plugin's demo.webp: the plugin in the real app in Chrome, its Raspberry Pi made up (`demo-pi.mjs`).
// `npm run demo` for all, `npm run demo -- raspi` for one. Needs Chrome or Chromium, and libwebp's img2webp.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { CameraKind as AskKind } from "../plugins/hailo-ask/contract.ts";
import { depth } from "../plugins/hailo-depth/contract.ts";
import { detection } from "../plugins/hailo-detection/contract.ts";
import { pose } from "../plugins/hailo-pose/contract.ts";
import { segmentation } from "../plugins/hailo-segmentation/contract.ts";
import { PiKind } from "../plugins/raspi/contract.ts";
import { fakeSsh, removeFake } from "../plugins/raspi/test/fake-ssh.node.ts";
import { CHIP } from "../plugins/raspi/test/sight-sample.ts";
import { PipelineKind } from "../plugins/speech/contract.ts";
import { earlierTalk } from "./demo-talk.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SECONDS = 10;

const CAMERA = { width: 1180, height: 700, phone: false };

/** A plugin's demo: what shows (its selector says it is there), and the window's size. */
const DEMOS = {
	raspi: { shows: "[data-raspi=online]", viewport: { width: 960, height: 900, phone: false } },
	"hailo-detection": { shows: "[data-camera=live]", viewport: CAMERA },
	"hailo-pose": { shows: "[data-camera=live]", viewport: CAMERA },
	"hailo-segmentation": { shows: "[data-camera=live]", viewport: CAMERA },
	"hailo-depth": { shows: "[data-camera=live]", viewport: CAMERA },
	"hailo-ask": { shows: "[data-ask]", viewport: { width: 900, height: 620, phone: false } },
	speech: { shows: "[data-pipeline=live]", viewport: CAMERA },
	workbench: { shows: "[data-workbench-load]", viewport: { width: 1280, height: 900, phone: false } },
} as const;
type Demo = keyof typeof DEMOS;

/** Each use case: its plugin's kind, its name, the starter's task and its model. */
const CASES = {
	"hailo-detection": { ...detection, title: "Object detection", task: "detection", model: "yolov11m_h10" },
	"hailo-pose": { ...pose, title: "Pose estimation", task: "pose", model: "yolov8s_pose_h10" },
	"hailo-segmentation": {
		...segmentation,
		title: "Instance segmentation",
		task: "segmentation",
		model: "yolov5n_seg_h10",
	},
	"hailo-depth": { ...depth, title: "Depth estimation", task: "depth", model: "scdepthv3" },
} as const;

type Case = keyof typeof CASES;
const caseOf = (name: Demo): Case | undefined =>
	name === "workbench" ? "hailo-detection" : name in CASES ? (name as Case) : undefined;

const asked = process.argv.slice(2);
for (const name of Object.keys(DEMOS) as Demo[]) if (asked.length === 0 || asked.includes(name)) await record(name);
process.exit();

async function record(name: Demo): Promise<void> {
	const { shows, viewport } = DEMOS[name];
	// Parts that move need more pictures a second than numbers that change.
	const frame = name === "workbench" ? 100 : 200;
	const now = Date.now();
	const shown = caseOf(name);
	const use = shown === undefined ? undefined : CASES[shown];
	// What `demo-pi.mjs` runs as its camera program.
	process.env.DEMO_TASK = name === "speech" ? "speech" : (use?.task ?? "detection");
	const loaded = JSON.stringify({
		__REALTIME_TIMESTAMP: String((now - 60_000) * 1000),
		__CURSOR: "loaded",
		MESSAGE: `[HAILO] loaded ${use?.model} + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s`,
	});
	const ssh = await fakeSsh({
		live: join(ROOT, "scripts/demo-pi.mjs"),
		answers: { SEES: "", TALKS: earlierTalk(now).join("\n"), "[HAILO": loaded, "0x1e60": CHIP },
		runs: "pi5-camera.sock",
	});
	const frames = await mkdtemp(join(tmpdir(), "selop-demo-"));
	const needed =
		name === "workbench" ? [...Object.keys(CASES), "speech", name, "circuit-board"] : name === "raspi" ? [] : [name];
	const plugins = ["raspi", ...needed].map((each) => join(ROOT, "plugins", each));
	const page = await openPage(
		{ plugins, as: (server, ctx) => owner(server, ctx), viewport, colorScheme: "dark" },
		context,
	);
	try {
		const { workspace, thing } = await things(page, name);
		await page.open(
			name === "workbench" ? `/-/~new/${workspace}?app=pi.coding.app` : `/at/w/${workspace}/t/${thing}`,
		);
		await page.browser.wait(`document.querySelector(${JSON.stringify(shows)})`);
		// Its hardware goes together and apart again while it is filmed.
		const press = `[...document.querySelectorAll("[data-workbench] button")].at(-1).click()`;
		const presses = name === "workbench" ? [3000, 6500] : [];
		const questions = name === "hailo-ask" ? askQuestions(page) : undefined;
		const shots: string[] = [];
		const start = Date.now();
		while (Date.now() - start < SECONDS * 1000) {
			if (presses[0] !== undefined && Date.now() - start > presses[0]) {
				presses.shift();
				await page.browser.evaluate(press);
			}
			const shot = join(frames, `${String(shots.length).padStart(4, "0")}.png`);
			if (name === "workbench") {
				// The picture alone.
				const clip = { x: 390, y: 76, width: 804, height: 478, scale: 1 };
				const { data } = (await page.browser.call("Page.captureScreenshot", {
					format: "png",
					clip,
				})) as { data: string };
				await writeFile(shot, data, "base64");
			} else await page.browser.screenshot(shot);
			shots.push(shot);
			await delay(Math.max(0, start + shots.length * frame - Date.now()));
		}
		await questions;
		const out = join(ROOT, "plugins", name, "demo.webp");
		execFileSync("img2webp", ["-loop", "0", "-lossless", "-m", "6", "-d", String(frame), ...shots, "-o", out], {
			stdio: "pipe",
		});
		console.log(`${out}: ${shots.length} frames, ${Math.round((await stat(out)).size / 1024)} KB`);
	} finally {
		await page.close(context);
		await removeFake(ssh);
		await rm(frames, { recursive: true, force: true });
	}
}

/** Types questions as a person would, each once the one before is answered. */
async function askQuestions({ browser }: OpenedPage): Promise<void> {
	const answered = (count: number) =>
		browser.wait(`document.querySelectorAll("[data-ask] article").length >= ${count}`);
	await browser.wait(`document.querySelector("[data-ask] form")`);
	for (const [at, question] of ["Is the dog still here?", "Where is it?"].entries()) {
		await answered(at);
		await delay(600);
		await browser.click("[data-ask] input");
		for (const letter of question) {
			await browser.call("Input.insertText", { text: letter });
			await delay(45);
		}
		await browser.enter();
	}
}

/** Makes the Raspberry Pi, and for the vision demo its camera; the thing to show. */
async function things(page: OpenedPage, name: Demo): Promise<{ workspace: WorkspaceId; thing: ThingId }> {
	const by = { kind: "person", person: page.as.person } as const;
	return page.server.host.root(async (ctx) => {
		const store = await ctx.get(Things, {});
		const workspace = await store.pi({}, ctx);
		const services = ["pi5-camera", "pi5-assistant"].map((service) => ({ name: service, user: true }));
		const input = { host: "pi@pi5.local", services, hot: 60 };
		const { thing: pi } = await makeThing(store, PiKind, { workspace, name: "Raspberry Pi 5", input, by }, ctx);
		if (name === "raspi") return { workspace, thing: pi };
		if (name === "speech") {
			const pipeline = { workspace, name: "Speech Pipeline", input: { pi }, by };
			return { workspace, thing: (await makeThing(store, PipelineKind, pipeline, ctx)).thing };
		}
		if (name === "hailo-ask") {
			const camera = { workspace, name: "Ask the camera", input: { pi }, by };
			return { workspace, thing: (await makeThing(store, AskKind, camera, ctx)).thing };
		}
		if (name === "workbench")
			await makeThing(store, PipelineKind, { workspace, name: "Speech Pipeline", input: { pi }, by }, ctx);
		const { Kind, title } = CASES[caseOf(name)!];
		return {
			workspace,
			thing: (await makeThing(store, Kind, { workspace, name: title, input: { pi }, by }, ctx)).thing,
		};
	}, context);
}
