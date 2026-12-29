// Ask the camera on the page: its view, its make form, its texts.
import { defineFacet, type InputOf, Translations } from "@earendil-works/pi-roam/v1";
import { ForumIcon, type MakeProps, thingPage, useMessages } from "@earendil-works/pi-roam/v1/web";
import { PiPick } from "../raspi/pi-pick.tsx";
import { AskScreen } from "./ask-view.tsx";
import { CameraKind, CameraView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, CameraKind, {
		title: messages.message("kindTitle"),
		icon: ForumIcon,
		views: [{ id: CameraView, title: messages.message("view"), area: "main", component: AskScreen, read: ["asked"] }],
		make: { component: Make },
	});
	self.contribute(Translations, messages.translations);
});

function Make(props: MakeProps<InputOf<typeof CameraKind>>) {
	const { t } = useMessages(messages);
	return <PiPick {...props} texts={{ pi: t("pi"), choosePi: t("choosePi"), noPi: t("noPi") }} />;
}
