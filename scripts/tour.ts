// Records one film of the whole pack, about a minute: `npm run tour [-- OUT.mp4]`. The real app in Chrome, with a cursor
// and captions; its Raspberry Pi and its model's answers are made up (`demo-pi.mjs`). Needs Chrome or Chromium, and ffmpeg.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { agentModel } from "../node_modules/@earendil-works/pi-roam/dist/src/api/v1/testing/test-harness.js";
import { CameraKind as AskKind } from "../plugins/hailo-ask/contract.ts";
import { depth } from "../plugins/hailo-depth/contract.ts";
import { detection } from "../plugins/hailo-detection/contract.ts";
import { pose } from "../plugins/hailo-pose/contract.ts";
import { segmentation } from "../plugins/hailo-segmentation/contract.ts";
import { PiKind } from "../plugins/raspi/contract.ts";
import { fakeSsh, removeFake } from "../plugins/raspi/test/fake-ssh.node.ts";
import { journalLine } from "../plugins/raspi/test/sample.ts";
import { CHIP } from "../plugins/raspi/test/sight-sample.ts";
import { PipelineKind } from "../plugins/speech/contract.ts";
import { earlierTalk } from "./demo-talk.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = resolve(process.argv[2] ?? join(ROOT, "out/tour.mp4"));
const VIEW = { width: 1600, height: 900 };
/** The film is 1920x1080. */
const SCALE = 1.2;
const FPS = 30;
const PLUGINS = ["raspi", "hailo-detection", "hailo-pose", "hailo-segmentation", "hailo-depth", "hailo-ask"].concat(
	["speech", "workbench", "circuit-board"], // biome-ignore format: two short rows
);

const MODELS: Readonly<Record<string, string>> = {
	detection: "yolov11m_h10",
	pose: "yolov8s_pose_h10",
	segmentation: "yolov5n_seg_h10",
	depth: "scdepthv3",
};

const frames = await mkdtemp(join(tmpdir(), "selop-tour-"));
/** Each picture and when it is in the film, in ms. */
const film: { readonly file: string; readonly at: number }[] = [];
let filmed = 0;

/** The cursor, captions and cards, over every page. */
const OVERLAY = `(() => {
	const start = () => {
		if (document.getElementById("tour")) return;
		const root = document.createElement("div");
		root.id = "tour";
		root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:ui-sans-serif,-apple-system,sans-serif";
		// The page's policy takes no style attribute in markup, only one set from here.
		root.innerHTML = '<div><div></div><div></div></div><div></div><svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 12-7 1 4 7-3 1.500-4-7-5 5z" fill="#fff" stroke="#111" stroke-width="1.300"/></svg>';
		const [card, caption, cursor] = root.children;
		card.id = "tour-card";
		card.style.cssText = "position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:#07140eee;color:#f3f7f2;opacity:0;transition:opacity .6s";
		card.children[0].style.cssText = "font-size:60px;font-weight:700;letter-spacing:-.02em";
		card.children[1].style.cssText = "font-size:25px;margin-top:18px;color:#d9b860";
		caption.id = "tour-caption";
		caption.style.cssText = "position:absolute;left:59.5%;top:9px;transform:translate(-50%,-12px);opacity:0;transition:opacity .35s,transform .35s;background:#07140ef2;color:#f3f7f2;border:1px solid #d9b860;border-radius:14px;padding:9px 22px;font-size:22px;font-weight:550;white-space:nowrap;box-shadow:0 8px 30px #000a";
		cursor.id = "tour-cursor";
		cursor.style.cssText = "position:absolute;left:0;top:0;opacity:0;filter:drop-shadow(0 2px 3px #000a)";
		// The scripted model's name says nothing to who watches.
		const sheet = new CSSStyleSheet();
		sheet.replaceSync("[data-providers-model-trigger] { visibility: hidden }");
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		document.documentElement.append(root);
	};
	if (document.documentElement) start(); else addEventListener("DOMContentLoaded", start);
	addEventListener("DOMContentLoaded", start);
})()`;

type Scene = {
	readonly page: OpenedPage;
	readonly things: Awaited<ReturnType<typeof make>>;
	caption(text: string): Promise<void>;
	card(title: string, sub?: string): Promise<void>;
	/** Moves the cursor there, as a hand would. */
	move(x: number, y: number, held?: boolean): Promise<void>;
	click(selector: string): Promise<void>;
	/** Films while `play` runs. */
	roll(play: () => Promise<void>): Promise<void>;
};

await scene("detection", async ({ page, things, caption, card, move, click, roll }) => {
	const { browser } = page;
	await page.open(`/-/~new/${things.pi}?app=pi.coding.app`);
	await browser.wait(`document.querySelector("[data-workbench-load]")`);
	await card("Pi Roam on a Raspberry Pi 5", "with an AI HAT+ 2: a starter pack of plugins");
	await delay(800);
	await roll(async () => {
		await delay(2600);
		await card("");
		await caption("Your hardware is the start screen");
		await delay(900);
		const box = await browser.box("[data-workbench] svg");
		const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.55];
		await move(x, y);
		await press(page, "mousePressed", x, y);
		await move(x + 170, y + 10, true);
		await move(x - 150, y - 5, true);
		await move(x, y, true);
		await press(page, "mouseReleased", x, y);
		await caption("Turn it, take it apart, press a part");
		await click("[data-workbench] section > button");
		await delay(1900);
		await click("[data-workbench] section > button");
		await delay(2100);
		await click("[data-workbench-part=pi] a");
		await browser.wait(`document.querySelector("[data-raspi=online]")`);
		await caption("Live health over SSH, nothing installed on the Pi");
		await delay(5500);
	});
	await watch(page, things, "detection", "Object detection on the Hailo-10H chip", { caption, roll });
});
await scene("pose", async ({ page, things, ...film }) => watch(page, things, "pose", "Pose estimation", film));
await scene("segmentation", async ({ page, things, ...film }) =>
	watch(page, things, "segmentation", "Instance segmentation", film),
);
await scene("depth", async ({ page, things, ...film }) => watch(page, things, "depth", "Depth estimation", film));
await scene("detection", async ({ page, things, caption, click, roll }) => {
	const { browser } = page;
	await page.open(`/at/w/${things.pi}/t/${things.ask}`);
	await browser.wait(`document.querySelector("[data-ask] form")`);
	await delay(4000);
	await roll(async () => {
		await caption("Ask the camera: a vision model on the chip answers");
		await click("[data-ask] input");
		await typed(page, "Is the dog still here?");
		await delay(300);
		await browser.enter();
		await browser.wait(`document.querySelectorAll("[data-ask] article").length >= 1`);
		await delay(4500);
	});
});
await scene("speech", async ({ page, things, caption, roll }) => {
	await page.open(`/at/w/${things.pi}/t/${things.speech}`);
	await page.browser.wait(`document.querySelector("[data-pipeline=live]")`);
	await roll(async () => {
		await caption("A local voice assistant, stage by stage");
		await delay(10_500);
	});
});
await scene(
	"detection",
	async ({ page, things, caption, card, click, roll }) => {
		const { browser } = page;
		const composer = "[data-coding-session] [data-message]";
		await page.open(`/w/${things.pi}/${things.project}/${things.session}?app=pi.coding.app`);
		await browser.wait(`document.querySelector(${JSON.stringify(composer)})`);
		// The monitor's first samples, and the camera's first frames.
		await delay(6500);
		await roll(async () => {
			await caption("Your agents read the same data");
			await click(composer);
			await typed(page, "How is the Pi doing, and what does its camera see?");
			await delay(300);
			await click("[data-coding-session] [data-composer-send]");
			await browser.wait(`document.body.textContent.includes("Nothing needs you")`);
			if (await browser.evaluate(`document.querySelector("[data-coding-session]").textContent.includes("failed")`))
				throw new Error("The agent's script failed");
			await delay(2200);
			// What it ran, beside its answer.
			await browser.evaluate(
				`{ [...document.querySelectorAll("[data-coding-session] button")].find((each) => each.textContent.includes("Ran a script")).id = "tour-steps" }`,
			);
			await click("#tour-steps");
			await delay(4000);
			await caption("");
			await card("Make it yours", "github.com/selop/raspberry-pi5-pi-roam");
			await delay(3400);
		});
	},
	sightings(Date.now()),
);

const list = film.map(({ file, at }, index) => {
	const until = film[index + 1]?.at ?? filmed;
	return `file '${file}'\nduration ${(Math.max(1, until - at) / 1000).toFixed(4)}`;
});
await writeFile(join(frames, "list.txt"), `${list.join("\n")}\nfile '${film.at(-1)!.file}'\n`);
await mkdir(dirname(OUT), { recursive: true });
execFileSync(
	"ffmpeg",
	["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt")].concat(
		["-vf", `fps=${FPS},scale=1920:1080:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`],
		["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-colorspace", "bt709", "-movflags", "+faststart", OUT],
	),
	{ stdio: "inherit" },
);
console.log(
	`${OUT}: ${(filmed / 1000).toFixed(1)} s, ${film.length} pictures (${((film.length / filmed) * 1000).toFixed(1)} a second), ${((await stat(OUT)).size / 1e6).toFixed(1)} MB`,
);
await rm(frames, { recursive: true, force: true });
process.exit();

async function watch(
	page: OpenedPage,
	things: Scene["things"],
	shown: "detection" | "pose" | "segmentation" | "depth",
	text: string,
	{ caption, roll }: Pick<Scene, "caption" | "roll">,
): Promise<void> {
	await page.open(`/at/w/${things.pi}/t/${things[shown]}`);
	await page.browser.wait(`document.querySelector("[data-camera=live]")`);
	await delay(1200);
	await roll(async () => {
		await caption(text);
		await delay(4500);
	});
}

async function press({ browser }: OpenedPage, type: string, x: number, y: number): Promise<void> {
	await browser.call("Input.dispatchMouseEvent", {
		type,
		x,
		y,
		button: "left",
		buttons: type === "mousePressed" ? 1 : 0,
		clickCount: 1,
	});
}

async function typed({ browser }: OpenedPage, text: string): Promise<void> {
	for (const letter of text) {
		await browser.call("Input.insertText", { text: letter });
		await delay(38);
	}
}

/**
 * Chrome's own pictures of the page as it changes, over a socket of its own: the tests' driver passes no events on, and
 * a screenshot during a click resizes the page under the mouse. Stops them when called.
 */
async function screencast(
	{ target }: OpenedPage["browser"],
	onPicture: (data: string, at: number) => void,
): Promise<() => void> {
	const processes = execFileSync("ps", ["-axo", "ppid=,command="], { encoding: "utf8", maxBuffer: 1e8 });
	const mine = processes
		.split("\n")
		.find((line) => Number.parseInt(line, 10) === process.pid && line.includes("--user-data-dir="));
	const profile = mine?.match(/--user-data-dir=(\S+)/)?.[1];
	if (profile === undefined) throw new Error("No Chrome of this process");
	const [port] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n");
	const socket = new WebSocket(`ws://127.0.0.1:${port}/devtools/page/${target}`);
	await new Promise((done, failed) => {
		socket.onopen = done;
		socket.onerror = failed;
	});
	let id = 0;
	const send = (method: string, params: object) => socket.send(JSON.stringify({ id: ++id, method, params }));
	const first = new Promise<void>((done) => {
		socket.onmessage = ({ data }) => {
			const { method, params } = JSON.parse(String(data));
			if (method !== "Page.screencastFrame") return;
			send("Page.screencastFrameAck", { sessionId: params.sessionId });
			onPicture(params.data, params.metadata.timestamp * 1000);
			done();
		};
	});
	send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080 });
	await first;
	return () => socket.close();
}

/** What the camera program said a minute ago, as the Raspberry Pi's journal has it. */
function sightings(now: number): string[] {
	const things = [
		{ label: "dog", score: 0.9, box: [0.3, 0.55, 0.22, 0.32] },
		{ label: "couch", score: 0.88, box: [0.02, 0.4, 0.5, 0.5] },
	];
	const start = now - 60_000;
	return [
		{ kind: "start", src: "camera", t: start },
		{ kind: "boxes", src: "camera", t: start + 500, things },
	].map((record) => journalLine(record.t, `[SEES] ${JSON.stringify(record)}`));
}

/** One stretch of the film on a server of its own, whose made-up camera program does `task`. */
async function scene(task: string, play: (scene: Scene) => Promise<void>, past: readonly string[] = []): Promise<void> {
	const now = Date.now();
	process.env.DEMO_TASK = task;
	const loaded = JSON.stringify({
		__REALTIME_TIMESTAMP: String((now - 60_000) * 1000),
		__CURSOR: "loaded",
		MESSAGE: `[HAILO] loaded ${MODELS[task] ?? MODELS.detection} + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s`,
	});
	const ssh = await fakeSsh({
		live: join(ROOT, "scripts/demo-pi.mjs"),
		answers: { SEES: past.join("\n"), TALKS: earlierTalk(now).join("\n"), "[HAILO": loaded, "0x1e60": CHIP },
		runs: "pi5-camera.sock",
	});
	const page = await openPage(
		{
			plugins: [TEST_MODEL_PROVIDER, ...PLUGINS.map((each) => join(ROOT, "plugins", each))],
			as: (server, ctx) => owner(server, ctx),
			viewport: { ...VIEW, phone: false },
			colorScheme: "dark",
			ownServer: "a scene of the film",
		},
		context,
	);
	const { browser } = page;
	let at = { x: VIEW.width * 0.72, y: VIEW.height * 0.8 };
	const set = (id: string, what: string) =>
		browser.evaluate(`{ const e = document.getElementById("tour-${id}"); ${what}; }`);
	const move: Scene["move"] = async (x, y, held = false) => {
		const from = at;
		const takes = Math.max(260, Math.min(750, Math.hypot(x - from.x, y - from.y) * 1.3));
		const begun = Date.now();
		for (let share = 0; share < 1; ) {
			share = (1 - Math.cos(Math.PI * Math.min(1, (Date.now() - begun) / takes))) / 2;
			at = { x: from.x + (x - from.x) * share, y: from.y + (y - from.y) * share };
			await set("cursor", `e.style.opacity = 1; e.style.transform = "translate(${at.x - 5}px,${at.y - 2}px)"`);
			const buttons = held ? { button: "left", buttons: 1 } : {};
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", ...at, ...buttons });
			await delay(16);
		}
	};
	try {
		await browser.call("Emulation.setDeviceMetricsOverride", { ...VIEW, deviceScaleFactor: SCALE, mobile: false });
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: OVERLAY });
		const playing = play({
			page,
			things: await make(page),
			move,
			caption: (text) =>
				set(
					"caption",
					text === ""
						? "e.style.opacity = 0"
						: `e.textContent = ${JSON.stringify(text)}; e.style.opacity = 1; e.style.transform = "translate(-50%,0)"`,
				).then(() => {}),
			card: (title, sub = "") =>
				set(
					"card",
					title === ""
						? "e.style.opacity = 0"
						: `e.children[0].textContent = ${JSON.stringify(title)}; e.children[1].textContent = ${JSON.stringify(sub)}; e.style.opacity = 1`,
				).then(() => {}),
			click: async (selector) => {
				await browser.wait(`document.querySelector(${JSON.stringify(selector)})`);
				const box = await browser.box(selector);
				await move(box.x + box.width / 2, box.y + box.height / 2);
				await delay(180);
				await browser.click(selector);
			},
			roll: async (acts) => {
				const begun = Date.now();
				const stop = await screencast(browser, (data, at) => {
					const file = join(frames, `${String(film.length).padStart(5, "0")}.jpg`);
					// The first picture is of the moment before.
					film.push({ file, at: filmed + Math.max(0, at - begun) });
					writeFileSync(file, data, "base64");
				});
				try {
					await acts();
				} finally {
					stop();
				}
				filmed += Date.now() - begun;
			},
		});
		// The browser's waits have no deadline of their own.
		const stuck = delay(90_000, undefined, { ref: false }).then(() => {
			throw new Error("The scene is stuck: /tmp/tour-failed.png shows where");
		});
		await Promise.race([playing, stuck]);
		console.log(`${task}: ${(filmed / 1000).toFixed(1)} s so far`);
	} catch (error) {
		console.error(error);
		await browser.screenshot("/tmp/tour-failed.png");
		throw error;
	} finally {
		await page.close(context);
		await removeFake(ssh);
	}
}

/** The Raspberry Pi, a thing of every plugin, and a session whose scripted model reads them. */
async function make(page: OpenedPage) {
	const folder = await mkdtemp(join(tmpdir(), "tour-"));
	return page.server.host.root(async (ctx) => {
		const store = await thingsStore(page.server.host, ctx);
		const kept = await ctx.get(Things, {});
		const one = await ctx.get(OneThing, { kind: ThisDevice.name });
		const machine = await until(one.thing, (thing) => thing !== "", ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const workspace = store.pi;
		const services = ["pi5-camera", "pi5-assistant"].map((name) => ({ name, user: true }));
		const input = { host: "pi@pi5.local", services, hot: 75 };
		const { thing: pi } = await makeThing(kept, PiKind, { workspace, name: "Raspberry Pi 5", input, by }, ctx);
		const on = { workspace, input: { pi }, by };
		const camera = async (Kind: typeof detection.Kind, name: string) =>
			(await makeThing(kept, Kind, { ...on, name }, ctx)).thing;
		const cameras = {
			detection: await camera(detection.Kind, "Object detection"),
			pose: await camera(pose.Kind, "Pose estimation"),
			segmentation: await camera(segmentation.Kind, "Instance segmentation"),
			depth: await camera(depth.Kind, "Depth estimation"),
		};
		const ask = (await makeThing(kept, AskKind, { ...on, name: "Ask the camera" }, ctx)).thing;
		const speech = (await makeThing(kept, PipelineKind, { ...on, name: "Speech Pipeline" }, ctx)).thing;
		const project = await store.makeWorkspace(
			{ kind: Project.name, workspace, name: "blinkenlights", input: { folder }, by },
			ctx,
		);
		const code = `const { now } = await tools.selop__raspi__pi__read({ pi: "${pi}" });
const { sessions } = await tools.selop__hailo_detection__camera__read({ camera: "${cameras.detection}" });
return { chip: now.snapshot.chip, throttled: now.snapshot.throttled, services: now.snapshot.services, sees: sessions[0].labels };`;
		const answer = `The Raspberry Pi is healthy:

- **Hardware:** no throttling, and the 5 V supply is steady.
- **Services:** \`pi5-camera\` and \`pi5-assistant\` are both running.
- **Camera:** it sees a dog and a couch.

Nothing needs you.`;
		const provider = await testModelProvider(
			page.server,
			{ workspace, by: page.as, script: [callAnswer("codemode", { code }), answer] },
			ctx,
		);
		const location = { kind: "folder", location: { machine, folder } } as const;
		const session = await store.makeWorkspace(
			{ kind: SessionWorkspace.name, workspace: project, name: "Check on the Pi", input: { location }, by },
			ctx,
		);
		const model = { provider, model: "faux-1" as ModelId, thinking: "off" } as const;
		await agentModel(page.server, sessionOf(session), model, ctx);
		return { ...cameras, pi: workspace, ask, speech, project, session };
	}, context);
}
