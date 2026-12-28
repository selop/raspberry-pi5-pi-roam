import { defineFacet } from "@earendil-works/pi-roam/v1";
import { sightTools } from "../raspi/sight/tools.ts";
import { detection } from "./contract.ts";

export default defineFacet((_host, self) =>
	sightTools(
		self,
		detection,
		"What a detector (YOLO) recognises through a Raspberry Pi's camera, as labelled boxes, and what a vision model says.",
	),
);
