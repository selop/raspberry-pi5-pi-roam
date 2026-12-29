// The look is stylesheets, which the page links while the plugin is on, the pictures they can't hold themselves, and the
// sessions' LEDs.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import "./board.css";
import { leds } from "./leds.tsx";
import { PulseHold } from "./pulse.ts";
import "./steps.css";
import { traces } from "./traces.ts";

export default defineFacet((_host, self) => {
	pageHold(self, TracesHold);
	pageHold(self, PulseHold);
	leds(self);
});

/** Gives the stylesheet the traces (`--board-traces`) for as long as the plugin is on. */
function TracesHold() {
	useLayoutEffect(() => {
		const { style } = document.documentElement;
		style.setProperty("--board-traces", `url("data:image/svg+xml,${encodeURIComponent(traces())}")`);
		return () => void style.removeProperty("--board-traces");
	}, []);
	return null;
}
