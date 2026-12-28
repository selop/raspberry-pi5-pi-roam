// The look is a stylesheet, which the page links while the plugin is on, and one picture it can't hold itself.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import "./board.css";
import { traces } from "./traces.ts";

export default defineFacet((_host, self) => pageHold(self, TracesHold));

/** Gives the stylesheet the traces (`--board-traces`) for as long as the plugin is on. */
function TracesHold() {
	useLayoutEffect(() => {
		const { style } = document.documentElement;
		style.setProperty("--board-traces", `url("data:image/svg+xml,${encodeURIComponent(traces())}")`);
		return () => void style.removeProperty("--board-traces");
	}, []);
	return null;
}
