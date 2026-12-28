// The maker of the plugin's names. A module of its own, so every file declaring a name imports it without a cycle.
import { plugin } from "@earendil-works/pi-roam/v1";

export const segmentationPlugin = plugin("selop.hailo-segmentation");
