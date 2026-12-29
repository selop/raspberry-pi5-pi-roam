import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, pageHold } from "@earendil-works/pi-roam/v1/web";
import { TitleBarView } from "@earendil-works/pi-roam/v1/web/chrome";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { CentredBar } from "./bar.tsx";
import { messages } from "./messages.ts";
import { workbenchPlugin } from "./plugin.ts";
import { WayHereHold } from "./way-here.tsx";
import { WorkbenchPart } from "./workbench.tsx";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "below", part: workbenchPlugin.id("scene"), component: WorkbenchPart });
	pageHold(self, WayHereHold);
	self.contribute(Components, [componentOf(TitleBarView, CentredBar, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});
