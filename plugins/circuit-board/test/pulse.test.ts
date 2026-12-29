// The sign of a working agent on a real page: the light on its trace in the transcript's running line and at the
// subagents, still and grey once they rest, in the built-in mark's own room; still too where motion is unwanted.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
const LINE = "[data-transcript-working] > span";
const SUBAGENTS = '[data-subagents-summary] span[aria-hidden="true"]:empty';

/** How the mark at `selector` is drawn. */
const drawn = (selector: string) => `(() => {
	const mark = document.querySelector(${JSON.stringify(selector)});
	const [own, trace, light] = [null, "::before", "::after"].map((part) => getComputedStyle(mark, part));
	const grey = document.createElement("i");
	grey.style.color = "var(--semantic-color-icon-secondary)";
	mark.parentElement.append(grey);
	const isGrey = trace.backgroundColor === getComputedStyle(grey).color;
	grey.remove();
	return {
		size: [mark.offsetWidth, mark.offsetHeight],
		builtIn: own.backgroundImage !== "none" || own.animationName !== "none",
		shape: trace.maskImage.startsWith('url("data:image/svg+xml,'),
		grey: isGrey,
		light: light.content === "none" ? "none" : light.animationName === "none" ? "still" : "runs",
	};
})()`;

const WORKING = { size: [16, 16], builtIn: false, shape: true, grey: false, light: "runs" };

for (const colorScheme of ["light", "dark"] as const) {
	it(`runs a light along a trace while an agent works: ${colorScheme}`, { skip: BROWSER_SKIP }, async () => {
		const folder = await mkdtemp(join(tmpdir(), "pulse-"));
		const page = await openPage(
			{
				plugins: [TEST_MODEL_PROVIDER, PLUGIN],
				as: (server, ctx) => owner(server, ctx),
				viewport: DESKTOP,
				colorScheme,
				ownServer: "its model's script",
			},
			context,
		);
		const { browser } = page;
		try {
			const path = await page.server.host.root(async (ctx) => {
				const store = await thingsStore(page.server.host, ctx);
				const one = await ctx.get(OneThing, { kind: ThisDevice.name });
				const machine = await until(one.thing, (thing) => thing !== "", ctx);
				const by = { kind: "person", person: page.as.person } as const;
				const project = await store.makeWorkspace(
					{ kind: Project.name, workspace: store.pi, name: "blinkenlights", input: { folder }, by },
					ctx,
				);
				// The subagent gets the same script: its spawn is refused, then it works as long as the main agent.
				const spawn = `return await tools.pi__subagents__tools__spawn({ name: "solder", task: "Check the joints" })`;
				const script = [
					callAnswer("codemode", { code: spawn }),
					callAnswer("bash", { command: "while [ ! -e done ]; do sleep 0.2; done" }),
					"All joints are good.",
				];
				const provider = await testModelProvider(page.server, { workspace: store.pi, by: page.as, script }, ctx);
				const location = { kind: "folder", location: { machine, folder } } as const;
				const session = await store.makeWorkspace(
					{ kind: SessionWorkspace.name, workspace: project, name: "Joints", input: { location }, by },
					ctx,
				);
				const model = { provider, model: "faux-1" as ModelId, thinking: "off" } as const;
				await agentModel(page.server, sessionOf(session), model, ctx);
				return `/w/${store.pi}/${project}/${session}?app=pi.coding.app`;
			}, context);
			await page.open(path);
			await browser.wait(`document.querySelector(${JSON.stringify(COMPOSER)})`);
			await browser.type(COMPOSER, "Check the joints");
			await browser.click("[data-coding-session] [data-composer-send]");
			await browser.wait(
				`document.querySelector('[data-subagents-summary-state="running"]') && document.querySelector(${JSON.stringify(LINE)})`,
			);
			assert.deepEqual(await browser.evaluate(drawn(LINE)), WORKING);
			assert.deepEqual(await browser.evaluate(drawn(SUBAGENTS)), WORKING);

			const scheme = { name: "prefers-color-scheme", value: colorScheme };
			const still = { name: "prefers-reduced-motion", value: "reduce" };
			await browser.call("Emulation.setEmulatedMedia", { features: [scheme, still] });
			assert.deepEqual(await browser.evaluate(drawn(LINE)), { ...WORKING, light: "still" });
			await browser.call("Emulation.setEmulatedMedia", { features: [scheme] });

			await writeFile(join(folder, "done"), "");
			await browser.wait(`document.querySelector('[data-subagents-summary-state="resting"]')`);
			assert.deepEqual(await browser.evaluate(drawn(SUBAGENTS)), { ...WORKING, grey: true, light: "none" });
		} finally {
			await page.close(context);
			await rm(folder, { recursive: true, force: true });
		}
	});
}
