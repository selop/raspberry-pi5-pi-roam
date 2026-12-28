// The camera on the page: its view, its make form, its texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, VisibilityIcon } from "@earendil-works/pi-roam/v1/web";
import { CameraMake } from "./camera-make.tsx";
import { CameraScreen } from "./camera-view.tsx";
import { CameraKind, CameraView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, CameraKind, {
		title: messages.message("kindTitle"),
		icon: VisibilityIcon,
		views: [
			{
				id: CameraView,
				title: messages.message("view"),
				area: "main",
				component: CameraScreen,
				read: ["sight"],
			},
		],
		make: { component: CameraMake },
	});
	self.contribute(Translations, messages.translations);
});
