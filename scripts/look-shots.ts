// The look in the real app, as pictures: `npm run look [-- OUT [off]]` (`off`: without the plugin, to compare).
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
// The tests' own way to choose a session's model, which `/v1/testing` doesn't export.
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { agentModel } from "../node_modules/@earendil-works/pi-roam/dist/src/api/v1/testing/test-harness.js";

const [out = "/tmp/look", off] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const plugin = fileURLToPath(new URL("../plugins/circuit-board", import.meta.url));
const COMPOSER = "[data-coding-session] [data-message]";
const ANSWER = `The board is healthy. Two things stand out:

- The fan holds the CPU at **51.7 °C**, well under the throttle point.
- \`my-app\` restarted once, at 08:12.

| Rail | Now | Limit |
| --- | --- | --- |
| 5 V input | 5.08 V | 4.63 V |
| Core | 0.88 V | 0.72 V |

\`\`\`python
def blink(pin: int, times: int = 3) -> None:
    for _ in range(times):  # one flash per beat
        led.toggle(pin)
        sleep(0.25)
\`\`\`

See [the pinout](https://pinout.xyz) for the header.`;

for (const scheme of ["light", "dark"] as const) {
	for (const viewport of [DESKTOP, PHONE]) {
		const name = `${scheme}-${viewport.phone ? "phone" : "desktop"}`;
		const page = await openPage(
			{
				plugins: [TEST_MODEL_PROVIDER, ...(off === "off" ? [] : [plugin])],
				as: (server, ctx) => owner(server, ctx),
				viewport,
				colorScheme: scheme,
				ownServer: "pictures",
			},
			context,
		);
		const { browser } = page;
		const shot = async (what: string) => {
			await delay(900);
			await browser.screenshot(join(out, `${name}-${what}.png`));
		};
		try {
			const folder = await mkdtemp(join(tmpdir(), "look-"));
			const { pi, project, session } = await page.server.host.root(async (ctx) => {
				const store = await thingsStore(page.server.host, ctx);
				const one = await ctx.get(OneThing, { kind: ThisDevice.name });
				const machine = await until(one.thing, (thing) => thing !== "", ctx);
				const by = { kind: "person", person: page.as.person } as const;
				const project = await store.makeWorkspace(
					{ kind: Project.name, workspace: store.pi, name: "blinkenlights", input: { folder }, by },
					ctx,
				);
				const provider = await testModelProvider(
					page.server,
					{
						workspace: store.pi,
						by: page.as,
						script: [callAnswer("bash", { command: "vcgencmd measure_temp || echo temp=51.7" }), ANSWER],
					},
					ctx,
				);
				const make = (title: string) =>
					store.makeWorkspace(
						{
							kind: SessionWorkspace.name,
							workspace: project,
							name: title,
							input: { location: { kind: "folder", location: { machine, folder } } },
							by,
						},
						ctx,
					);
				await make("Wire up the GPIO buttons");
				for (let index = 1; index <= (scheme === "light" ? 12 : 18); index++)
					await make(`Try number ${index} with the servo`);
				await make("Quieter fan curve");
				const session = await make("Check the board's health");
				await agentModel(
					page.server,
					sessionOf(session),
					{ provider, model: "faux-1" as ModelId, thinking: "off" },
					ctx,
				);
				return { pi: store.pi, project, session };
			}, context);
			await page.open(`/w/${pi}/${project}/${session}?app=pi.coding.app`);
			await browser.wait(`document.querySelector(${JSON.stringify(COMPOSER)})`);
			await browser.type(COMPOSER, "How is the Raspberry Pi doing?");
			await browser.click("[data-coding-session] [data-composer-send]");
			await browser.wait(`document.body.textContent.includes("See the pinout")`);
			await shot("session");
			await browser.type(COMPOSER, "Slow the fan at night");
			await shot("draft");
			if (!viewport.phone) {
				await browser.click("[data-coding-new-more]");
				await shot("menu");
				await browser.escape();
				await browser.click("[data-providers-model-trigger]");
				await shot("models");
				await browser.escape();
			}
			await page.open(`/-/~new/${pi}?app=pi.coding.app`);
			await browser.wait(`document.querySelector("[data-coding-start-composer] [data-message]")`);
			await shot("start");
			await page.open("/?app=pi.home.app");
			await delay(2500);
			await shot("home");
			await page.open(`/w/${pi}/${project}/${session}?app=pi.coding.app&modal=pi.chrome.me/preferences`);
			await delay(1200);
			await shot("settings");
			await page.open("/?app=pi.chrome.plugins");
			await delay(1200);
			await shot("plugins");
			console.log(name);
		} catch (error) {
			await shot("failed");
			console.error(name, error);
		} finally {
			await page.close(context);
		}
	}
}
process.exit();
