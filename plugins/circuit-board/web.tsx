// The look is stylesheets, which the page links while the plugin is on and the pictures they can't hold themselves.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import "./board.css";
import { PulseHold } from "./pulse.ts";
import { traces } from "./traces.ts";

export default defineFacet((_host, self) => {
	pageHold(self, TracesHold);
	pageHold(self, PulseHold);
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
