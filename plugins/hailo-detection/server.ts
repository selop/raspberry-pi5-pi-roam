import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSight } from "../raspi/sight/serve.ts";
import { detection } from "./contract.ts";

export default defineFacet((host) => serveSight(host, detection, "boxes"));
