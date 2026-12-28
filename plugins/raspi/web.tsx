// The Pi on the page: its view, its settings, its make form, and its alarm in the Inbox.
import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MemoryIcon, requestForm, thingPage, useMessages } from "@earendil-works/pi-roam/v1/web";
import { AlarmRequest, PiKind, PiView } from "./contract.ts";
import { messages } from "./messages.ts";
import { PiMake, PiSettings, SETTINGS_READ } from "./pi-form.tsx";
import { PI_READ, PiScreen } from "./pi-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, PiKind, {
		title: messages.message("kindTitle"),
		icon: MemoryIcon,
		views: [{ id: PiView, title: messages.message("view"), area: "main", component: PiScreen, read: PI_READ }],
		settings: { component: PiSettings, read: SETTINGS_READ },
		make: { component: PiMake },
	});
	requestForm(self, AlarmRequest, ({ canAnswer, pending, answer }) => (
		<Acknowledge disabled={!canAnswer || pending} onPress={() => void answer({})} />
	));
	self.contribute(Translations, messages.translations);
});

function Acknowledge({ disabled, onPress }: { readonly disabled: boolean; readonly onPress: () => void }) {
	const { t } = useMessages(messages);
	return (
		<Button disabled={disabled} onClick={onPress}>
			{t("acknowledge")}
		</Button>
	);
}
