// A camera's make form: which of the Raspberry Pis watched here it is on, chosen already where there is one.
import { type InputOf, idOf } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type MakeProps,
	PickRow,
	RowList,
	RowNote,
	useMakeState,
	useMessages,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type PiId, PiKind } from "../contract.ts";
import type { SightPlugin } from "./define.ts";

type Props = MakeProps<InputOf<SightPlugin["Kind"]>> & Pick<SightPlugin, "messages">;

export function CameraMake({ messages, workspace, onState, prefill }: Props) {
	const { t } = useMessages(messages);
	const listed = useThings(workspace, { kind: PiKind });
	const [picked, setPicked] = useState<PiId | undefined>(prefill?.pi);
	const pis =
		listed.kind === "ready"
			? listed.rows.flatMap((row) => {
					const value = idOf(PiKind, row);
					return value === undefined ? [] : [{ value, label: row.name }];
				})
			: undefined;
	const pi = picked ?? (pis?.length === 1 ? pis[0]!.value : undefined);
	const waiting = pis === undefined;
	const none = pis?.length === 0;
	useMakeState(
		onState,
		() =>
			waiting
				? { kind: "waiting" }
				: pi === undefined
					? { kind: "missing", line: t(none ? "noPi" : "choosePi") }
					: { kind: "ready", input: { pi } },
		[waiting, pi, none, t],
	);
	if (listed.kind === "failed") return <ErrorLine text={listed.error} />;
	if (pis === undefined) return null;
	if (none) return <RowNote>{t("noPi")}</RowNote>;
	return (
		<RowList>
			<PickRow
				label={t("pi")}
				onPick={setPicked}
				options={pis}
				placeholder={t("choosePi")}
				value={pi ?? ("" as PiId)}
			/>
		</RowList>
	);
}
