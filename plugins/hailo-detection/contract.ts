// Object detection: the camera kind every use case has (`raspi/sight/define.ts`), under this plugin's name.
import { defineSight } from "../raspi/sight/define.ts";
import { sightMessages } from "../raspi/sight/texts.ts";
import { detectionPlugin } from "./plugin.ts";

export const detection = defineSight(
	detectionPlugin,
	sightMessages(detectionPlugin, { en: "Object detection", de: "Objekterkennung" }),
);
