// Records each plugin's demo.webp: the plugin in the real app in Chrome, its Raspberry Pi made up (`demo-pi.mjs`).
// `npm run demo` for all, `npm run demo -- raspi` for one. Needs Chrome or Chromium, and libwebp's img2webp.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { CameraKind } from "../plugins/hailo-vision/contract.ts";
import { CHIP } from "../plugins/hailo-vision/test/sample.ts";
import { PiKind } from "../plugins/raspi/contract.ts";
import { fakeSsh, removeFake } from "../plugins/raspi/test/fake-ssh.node.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SECONDS = 10;
const FRAME_MS = 200;

/** A plugin's demo: what shows (its selector says it is there), and the window's size. */
const DEMOS = {
	raspi: { shows: "[data-raspi=online]", viewport: { width: 960, height: 900, phone: false } },
	"hailo-vision": { shows: "[data-camera=live]", viewport: { width: 1280, height: 720, phone: false } },
} as const;
type Demo = keyof typeof DEMOS;

const asked = process.argv.slice(2);
for (const name of Object.keys(DEMOS) as Demo[]) if (asked.length === 0 || asked.includes(name)) await record(name);
process.exit();

async function record(name: Demo): Promise<void> {
	const { shows, viewport } = DEMOS[name];
	const now = Date.now();
	const loaded = JSON.stringify({
		__REALTIME_TIMESTAMP: String((now - 60_000) * 1000),
		__CURSOR: "loaded",
		MESSAGE: "[HAILO] loaded YOLOv11m + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s",
	});
	const ssh = await fakeSsh({
		live: join(ROOT, "scripts/demo-pi.mjs"),
		answers: { SEES: "", "[HAILO": loaded, "0x1e60": CHIP },
	});
	const frames = await mkdtemp(join(tmpdir(), "selop-demo-"));
	const plugins = ["raspi", "hailo-vision"].map((each) => join(ROOT, "plugins", each));
	const page = await openPage(
		{ plugins, as: (server, ctx) => owner(server, ctx), viewport, colorScheme: "dark" },
		context,
	);
	try {
		const { workspace, thing } = await things(page, name);
		await page.open(`/at/w/${workspace}/t/${thing}`);
		await page.browser.wait(`document.querySelector(${JSON.stringify(shows)})`);
		const shots: string[] = [];
		const start = Date.now();
		while (Date.now() - start < SECONDS * 1000) {
			const shot = join(frames, `${String(shots.length).padStart(4, "0")}.png`);
			await page.browser.screenshot(shot);
			shots.push(shot);
			await delay(Math.max(0, start + shots.length * FRAME_MS - Date.now()));
		}
		const out = join(ROOT, "plugins", name, "demo.webp");
		execFileSync("img2webp", ["-loop", "0", "-lossless", "-m", "6", "-d", String(FRAME_MS), ...shots, "-o", out], {
			stdio: "pipe",
		});
		console.log(`${out}: ${shots.length} frames, ${Math.round((await stat(out)).size / 1024)} KB`);
	} finally {
		await page.close(context);
		await removeFake(ssh);
		await rm(frames, { recursive: true, force: true });
	}
}

/** Makes the Raspberry Pi, and for the vision demo its camera; the thing to show. */
async function things(page: OpenedPage, name: Demo): Promise<{ workspace: WorkspaceId; thing: ThingId }> {
	const by = { kind: "person", person: page.as.person } as const;
	return page.server.host.root(async (ctx) => {
		const store = await ctx.get(Things, {});
		const workspace = await store.pi({}, ctx);
		const services = ["camera", "assistant"].map((service) => ({ name: service, user: true }));
		const input = { host: "pi@pi5.local", services, hot: 60 };
		const { thing: pi } = await makeThing(store, PiKind, { workspace, name: "Raspberry Pi 5", input, by }, ctx);
		if (name === "raspi") return { workspace, thing: pi };
		const camera = { workspace, name: "Living room camera", input: { pi }, by };
		return { workspace, thing: (await makeThing(store, CameraKind, camera, ctx)).thing };
	}, context);
}
