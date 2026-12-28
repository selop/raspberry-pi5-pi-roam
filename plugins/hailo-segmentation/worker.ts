import { defineFacet } from "@earendil-works/pi-roam/v1";
import { sightTools } from "../raspi/sight/tools.ts";
import { segmentation } from "./contract.ts";

export default defineFacet((_host, self) =>
	sightTools(self, segmentation, "The outline of each thing in front of a Raspberry Pi's camera."),
);
