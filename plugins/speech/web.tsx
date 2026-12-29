import { defineFacet, type InputOf, Translations } from "@earendil-works/pi-roam/v1";
import { type MakeProps, MonitoringIcon, thingPage, useMessages } from "@earendil-works/pi-roam/v1/web";
import { PiPick } from "../raspi/pi-pick.tsx";
import { PipelineKind, PipelineView } from "./contract.ts";
import { messages } from "./messages.ts";
import { PIPELINE_READ, PipelineScreen } from "./pipeline-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, PipelineKind, {
		title: messages.message("kindTitle"),
		icon: MonitoringIcon,
		views: [
			{
				id: PipelineView,
				title: messages.message("view"),
				area: "main",
				component: PipelineScreen,
				read: PIPELINE_READ,
			},
		],
		make: { component: Make },
	});
	self.contribute(Translations, messages.translations);
});

function Make(props: MakeProps<InputOf<typeof PipelineKind>>) {
	const { t } = useMessages(messages);
	return <PiPick {...props} texts={{ pi: t("pi"), choosePi: t("choosePi"), noPi: t("noPi") }} />;
}
