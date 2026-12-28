// The look on a real page: the plugin loads, its tokens win over Pi Roam's own on both themes, its selectors find their
// parts, and the sidebar has its traces.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");

// The built stylesheet drops the zero before a point.
/** What the page looks like: tokens as they resolve, and the parts' own styles. */
const LOOK = `(() => {
	const root = getComputedStyle(document.documentElement);
	const of = (selector, pseudo) => getComputedStyle(document.querySelector(selector), pseudo);
	const send = document.querySelector("[data-composer-send]");
	return {
		small: root.getPropertyValue("--semantic-dimension-radius-small").trim(),
		primary: root.getPropertyValue("--semantic-color-background-fill-primary").trim(),
		canvas: root.getPropertyValue("--semantic-color-background-canvas").trim(),
		sendRound: parseFloat(getComputedStyle(send).borderTopLeftRadius) >= send.offsetHeight / 2,
		field: of("[data-composer-field]").borderTopLeftRadius,
		traces: of("[data-coding-sidebar]").backgroundImage.startsWith('url("data:image/svg+xml,'),
	};
})()`;

for (const [colorScheme, canvas] of [
	["light", "oklch(99.14% .003 160)"],
	["dark", "oklch(22.27% .026 160)"],
] as const) {
	it(`rounds and colours the page: ${colorScheme}`, { skip: BROWSER_SKIP }, async () => {
		const page = await openPage(
			{ plugins: [PLUGIN], as: (server, ctx) => owner(server, ctx), viewport: DESKTOP, colorScheme },
			context,
		);
		try {
			await page.open("/?app=pi.coding.app");
			await page.browser.wait(
				`document.querySelector("[data-coding-sidebar]") && document.querySelector("[data-composer-send]")`,
			);
			assert.deepEqual(await page.browser.evaluate(LOOK), {
				small: ".625rem",
				primary: "oklch(48.15% .105 155)",
				canvas,
				sendRound: true,
				field: "22px",
				traces: true,
			});
		} finally {
			await page.close(context);
		}
	});
}
