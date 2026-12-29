// The sign of a working agent, in the place of pi's braille comet: a short trace into a via. The drawing is pulse.css's;
// its shape comes from here, since a plugin's stylesheet may hold no `url()`.
import { useLayoutEffect } from "react";
import "./pulse.css";

/** The trace, its bend round, and the via's ring, on a 16 by 16 grid (pulse.css runs its light along the same points). */
const SHAPE = [
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="#000" stroke-width="1.5">',
	'<path stroke-linecap="round" d="M1.25 12H4.2Q6 12 7.27 10.73L10.23 7.77"/><circle cx="12" cy="6" r="2.5"/></svg>',
].join("");

/** Gives the stylesheet the shape (`--board-pulse-shape`) for as long as the plugin is on. */
export function PulseHold() {
	useLayoutEffect(() => {
		const { style } = document.documentElement;
		style.setProperty("--board-pulse-shape", `url("data:image/svg+xml,${encodeURIComponent(SHAPE)}")`);
		return () => void style.removeProperty("--board-pulse-shape");
	}, []);
	return null;
}
