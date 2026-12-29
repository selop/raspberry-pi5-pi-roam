import { defineFacet } from "@earendil-works/pi-roam/v1";
import { VisibilityIcon } from "@earendil-works/pi-roam/v1/web";
import { sightPage } from "../raspi/sight/page.tsx";
import { detection } from "./contract.ts";

export default defineFacet((_host, self) => sightPage(self, detection, "boxes", VisibilityIcon));
