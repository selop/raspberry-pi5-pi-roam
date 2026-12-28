// A Pi's settings as rows, shared by the make form and the Settings part.
import { Button } from "@earendil-works/elanor-react";
import type { InputOf } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	InputRow,
	type MakeProps,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
	useMessageText,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { PiKind } from "./contract.ts";
import { EMPTY, type Fields, fieldsOf, settingsOf } from "./fields.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["settings"] as const;

/** Each field's row, in order. */
const ROWS = [
	{ field: "host", label: "host", hint: "hostHint", placeholder: "pi@raspberrypi.local" },
	{ field: "user", label: "userServices", hint: "userHint", placeholder: "my-app, my-worker" },
	{ field: "system", label: "systemServices", hint: "systemHint", placeholder: "nginx, docker" },
	{ field: "hot", label: "hot", hint: undefined, placeholder: "75" },
] as const;

type RowsProps = {
	readonly fields: Fields;
	readonly onChange: (fields: Fields) => void;
	readonly onSubmit?: () => void;
};

function FieldRows({ fields, onChange, onSubmit }: RowsProps) {
	const { t } = useMessages(messages);
	return (
		<RowList>
			{ROWS.map(({ field, label, hint, placeholder }) => (
				<InputRow
					data={{ "data-raspi-field": field }}
					description={hint === undefined ? undefined : t(hint)}
					end={field === "hot" ? "°C" : undefined}
					key={field}
					label={t(label)}
					onChange={(value) => onChange({ ...fields, [field]: value })}
					onSubmit={onSubmit}
					placeholder={placeholder}
					value={fields[field]}
				/>
			))}
		</RowList>
	);
}

export function PiMake({ onState, prefill }: MakeProps<InputOf<typeof PiKind>>) {
	const text = useMessageText();
	const [fields, setFields] = useState<Fields>({ ...EMPTY, host: prefill?.host ?? "" });
	useMakeState(onState, () => {
		const typed = settingsOf(fields);
		const name = fields.host.trim();
		return "problem" in typed
			? { kind: "missing", line: text(typed.problem), name }
			: { kind: "ready", input: typed.settings, name };
	}, [fields, text]);
	return <FieldRows fields={fields} onChange={setFields} />;
}

export function PiSettings({ held, readOnly }: ThingSettingsProps<typeof PiKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const { settings } = held.data;
	const manage = readOnly ? undefined : held.can.manage;
	const action = useAction(held);
	// What the person typed and hasn't saved; none: the rows show the settings as they are.
	const [draft, setDraft] = useState<Fields>();
	if (settings === null) return null;
	const now = fieldsOf(settings);
	if (manage === undefined)
		return (
			<RowList>
				{ROWS.map(({ field, label }) => (
					<ValueRow key={field} label={t(label)} value={field === "hot" ? `${now.hot} °C` : now[field]} />
				))}
			</RowList>
		);
	const typed = draft === undefined ? undefined : settingsOf(draft);
	const save = async () => {
		if (typed === undefined || "problem" in typed) return;
		const result = await action.run((ctx) => manage.configure(typed.settings, ctx));
		if (result.kind === "done") setDraft(undefined);
	};
	return (
		<>
			<FieldRows fields={draft ?? now} onChange={setDraft} onSubmit={() => void save()} />
			<ErrorLine text={typed !== undefined && "problem" in typed ? text(typed.problem) : action.error} />
			{draft === undefined ? null : (
				<Button
					disabled={typed === undefined || "problem" in typed}
					onClick={() => void save()}
					pending={action.pending}
				>
					{t("save")}
				</Button>
			)}
		</>
	);
}
