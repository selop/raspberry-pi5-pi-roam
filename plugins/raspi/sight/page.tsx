// A plugin's cameras on the page: the view, the make form and the texts, the same for every use case.
import { type FacetSelf, type InputOf, Translations } from "@earendil-works/pi-roam/v1";
import { type MakeProps, type ThingViewProps, thingPage } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";
import type { SightPlugin } from "./define.ts";
import { CameraMake } from "./make.tsx";
import { CameraScreen } from "./view.tsx";

export function sightPage(self: FacetSelf, { Kind, View, messages }: SightPlugin, icon: ComponentType): void {
	function Screen({ held }: ThingViewProps<SightPlugin["Kind"], readonly ["sight"]>) {
		return <CameraScreen held={held} messages={messages} />;
	}
	function Make(props: MakeProps<InputOf<SightPlugin["Kind"]>>) {
		return <CameraMake {...props} messages={messages} />;
	}
	thingPage(self, Kind, {
		title: messages.message("kindTitle"),
		icon,
		views: [{ id: View, title: messages.message("view"), area: "main", component: Screen, read: ["sight"] }],
		make: { component: Make },
	});
	self.contribute(Translations, messages.translations);
}
