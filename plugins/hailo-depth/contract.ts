// Depth estimation: the camera kind every use case has (`raspi/sight/define.ts`), under this plugin's name.
import { defineSight } from "../raspi/sight/define.ts";
import { sightMessages } from "../raspi/sight/texts.ts";
import { depthPlugin } from "./plugin.ts";

export const depth = defineSight(
	depthPlugin,
	sightMessages(depthPlugin, { en: "Depth estimation", de: "Tiefenschätzung" }),
);
