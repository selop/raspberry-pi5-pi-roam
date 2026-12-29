import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PersonIcon } from "@earendil-works/pi-roam/v1/web";
import { sightPage } from "../raspi/sight/page.tsx";
import { pose } from "./contract.ts";

export default defineFacet((_host, self) => sightPage(self, pose, "poses", PersonIcon));
