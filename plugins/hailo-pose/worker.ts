import { defineFacet } from "@earendil-works/pi-roam/v1";
import { sightTools } from "../raspi/sight/tools.ts";
import { pose } from "./contract.ts";

export default defineFacet((_host, self) =>
	sightTools(self, pose, "How people stand and move in front of a Raspberry Pi's camera, as 17 body points each."),
);
