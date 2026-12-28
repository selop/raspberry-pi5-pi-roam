// Instance segmentation: the camera kind every use case has (`raspi/sight/define.ts`), under this plugin's name.
import { defineSight } from "../raspi/sight/define.ts";
import { sightMessages } from "../raspi/sight/texts.ts";
import { segmentationPlugin } from "./plugin.ts";

export const segmentation = defineSight(
	segmentationPlugin,
	sightMessages(segmentationPlugin, { en: "Instance segmentation", de: "Instanzsegmentierung" }),
);
