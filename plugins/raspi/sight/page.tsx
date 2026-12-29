// A plugin's cameras on the page: the view, the make form and the texts, the same for every use case.
import { type FacetSelf, type InputOf, Translations } from "@earendil-works/pi-roam/v1";
import { type MakeProps, type ThingViewProps, thingPage, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";
import { PiPick } from "../pi-pick.tsx";
import type { SightPlugin } from "./define.ts";
import { TASKS, type UseCase } from "./schema.ts";
import { CameraScreen } from "./view.tsx";

export function sightPage(
	self: FacetSelf,
	{ Kind, View, messages }: SightPlugin,
	use: UseCase,
	icon: ComponentType,
): void {
	function Screen({ held, workspace }: ThingViewProps<SightPlugin["Kind"], readonly ["sight"]>) {
		return <CameraScreen held={held} messages={messages} task={TASKS[use]} workspace={workspace} />;
	}
	function Make(props: MakeProps<InputOf<SightPlugin["Kind"]>>) {
		const { t } = useMessages(messages);
		return <PiPick {...props} texts={{ pi: t("pi"), choosePi: t("choosePi"), noPi: t("noPi") }} />;
	}
	thingPage(self, Kind, {
		title: messages.message("kindTitle"),
		icon,
		views: [{ id: View, title: messages.message("view"), area: "main", component: Screen, read: ["sight"] }],
		make: { component: Make },
	});
	self.contribute(Translations, messages.translations);
}
