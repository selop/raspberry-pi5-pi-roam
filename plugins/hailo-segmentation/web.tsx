import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ShapesIcon } from "@earendil-works/pi-roam/v1/web";
import { sightPage } from "../raspi/sight/page.tsx";
import { segmentation } from "./contract.ts";

export default defineFacet((_host, self) => sightPage(self, segmentation, "masks", ShapesIcon));
