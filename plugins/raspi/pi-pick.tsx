// The make form of a thing on a watched Pi, for the plugins that have one: which of the Pis watched here it is on, chosen
// already where there is one.
import { idOf } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type MakeProps,
	PickRow,
	RowList,
	RowNote,
	useMakeState,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type PiId, PiKind } from "./contract.ts";

type Props = MakeProps<{ readonly pi: PiId }> & {
	/** The plugin's own texts: the row's label, what to do, and what is missing without a Pi. */
	readonly texts: { readonly pi: string; readonly choosePi: string; readonly noPi: string };
};

export function PiPick({ texts, workspace, onState, prefill }: Props) {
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
					? { kind: "missing", line: none ? texts.noPi : texts.choosePi }
					: { kind: "ready", input: { pi } },
		[waiting, pi, none, texts.noPi, texts.choosePi],
	);
	if (listed.kind === "failed") return <ErrorLine text={listed.error} />;
	if (pis === undefined) return null;
	if (none) return <RowNote>{texts.noPi}</RowNote>;
	return (
		<RowList>
			<PickRow
				label={texts.pi}
				onPick={setPicked}
				options={pis}
				placeholder={texts.choosePi}
				value={pi ?? ("" as PiId)}
			/>
		</RowList>
	);
}
