// Pose estimation: the camera kind every use case has (`raspi/sight/define.ts`), under this plugin's name.
import { defineSight } from "../raspi/sight/define.ts";
import { sightMessages } from "../raspi/sight/texts.ts";
import { posePlugin } from "./plugin.ts";

export const pose = defineSight(posePlugin, sightMessages(posePlugin, { en: "Pose estimation", de: "Posenerkennung" }));
