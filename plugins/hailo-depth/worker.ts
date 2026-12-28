import { defineFacet } from "@earendil-works/pi-roam/v1";
import { sightTools } from "../raspi/sight/tools.ts";
import { depth } from "./contract.ts";

export default defineFacet((_host, self) =>
	sightTools(
		self,
		depth,
		"How far things are from a Raspberry Pi's camera, as a coarse map (nearer and farther, no metres).",
	),
);
