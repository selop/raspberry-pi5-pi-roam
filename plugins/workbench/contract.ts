// What the parts lead to: the monitored Raspberry Pis and the cameras of every use case, in a place and everywhere below it.
import { depth } from "../hailo-depth/contract.ts";
import { detection } from "../hailo-detection/contract.ts";
import { pose } from "../hailo-pose/contract.ts";
import { segmentation } from "../hailo-segmentation/contract.ts";
import { PiKind } from "../raspi/contract.ts";
import { workbenchPlugin } from "./plugin.ts";

export const Hardware = workbenchPlugin.selection("hardware", {
	kinds: [PiKind, detection.Kind, pose.Kind, segmentation.Kind, depth.Kind],
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});
