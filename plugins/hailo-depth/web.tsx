import { defineFacet } from "@earendil-works/pi-roam/v1";
import { LayersIcon } from "@earendil-works/pi-roam/v1/web";
import { sightPage } from "../raspi/sight/page.tsx";
import { depth } from "./contract.ts";

export default defineFacet((_host, self) => sightPage(self, depth, "depth", LayersIcon));
