// Turning a use case on and off, wherever one shows: a toggle, and beside it what the toggle can't say. What has to stop for it is asked about by name.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmSheet, ErrorLine, useAction, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { standingOf } from "../camera-program.ts";
import { type PiId, PiKind, type ServiceName, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./switch.module.css";

const NOW = ["now"] as const;

type Props = {
	readonly workspace: WorkspaceId;
	readonly pi: PiId;
	readonly task: Task;
	/** Whether its results arrive now; left out where nobody knows. */
	readonly live?: boolean;
	/** Another use case is being switched: this one waits, since each switch sets them all. */
	readonly locked?: boolean;
	/** Told when a switch begins, and when the Raspberry Pi's own answer to it is in. */
	readonly onBusy?: (busy: boolean) => void;
};

/** Nothing while the Raspberry Pi isn't there, or isn't the reader's to see. */
export function UseCaseSwitch({ workspace, pi, task, live, locked = false, onBusy }: Props) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, NOW);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const now = held?.data.now;
	const at = now?.snapshot?.at ?? 0;
	const newest = useRef(at);
	useEffect(() => {
		newest.current = at;
	}, [at]);
	/** The services someone is asked about, as they were when the button was pressed. */
	const [asked, setAsked] = useState<readonly ServiceName[]>();
	const [switched, setSwitched] = useState<"no" | "running" | number>("no");
	/** What it was switched to: the toggle stands there while the Raspberry Pi gets to it. */
	const [wanted, setWanted] = useState(false);
	// Until the sample after it: the one from before would switch back what was just switched.
	const busy = switched === "running" || (typeof switched === "number" && at <= switched);
	useEffect(() => onBusy?.(busy), [busy, onBusy]);
	if (now?.status !== "online" || now.snapshot === null) return null;
	const { is, next, stops, blocked, back } = standingOf(now.snapshot, task);
	const names = (units: readonly { readonly name: string }[]) => units.map(({ name }) => name).join(", ");
	const manage = held?.can.manage;
	const state = () => {
		if (is === "absent") return live === true ? t("useCaseLive") : t("noProgram");
		if (is === "on")
			return [
				...(live === undefined ? [] : [t(live ? "useCaseLive" : "useCaseWaiting")]),
				...(now.snapshot?.program?.pretend === true ? [t("madeUp")] : []),
			].join(" · ");
		if (live === true) return t("useCaseLive");
		// In a list the toggle is enough: who has to stop is asked when it is pressed.
		return live === false && stops.length > 0 ? t("heldBy", names(stops)) : "";
	};
	const run = async (
		ctx: Parameters<NonNullable<typeof manage>["runUseCases"]>[1],
		agreed: readonly ServiceName[] = [],
	) => {
		setSwitched("running");
		setWanted(is !== "on");
		try {
			await manage!.runUseCases({ tasks: [...next], stops: [...agreed] }, ctx);
			setSwitched(newest.current);
		} catch (error) {
			setSwitched("no");
			throw error;
		}
	};
	return (
		<div className={styles.switch} data-use-case={task} data-use-case-is={is}>
			{is === "absent" ? null : (
				<Toggle
					busy={busy}
					disabled={locked || manage === undefined || blocked.length > 0}
					label={t(task)}
					on={busy ? wanted : is === "on"}
					onPress={() => (stops.length > 0 ? setAsked(stops) : void action.run((ctx) => run(ctx)))}
				/>
			)}
			<Beside
				live={!busy && live === true}
				text={busy ? t("switching") : blocked.length > 0 ? t("blockedBy", blocked.join(", ")) : state()}
			/>
			{asked === undefined ? null : (
				<ConfirmSheet
					act={t("stopAct")}
					onClose={() => setAsked(undefined)}
					onConfirm={(ctx) => run(ctx, asked)}
					text={t("stopText", names(asked))}
					title={t("stopTitle", names(asked))}
				/>
			)}
			{back.length === 0 ? null : <span className={styles.note}>{t("backText", names(back))}</span>}
			<ErrorLine text={action.error} />
		</div>
	);
}

function Beside({ text, live }: { readonly text: string; readonly live: boolean }) {
	return text === "" ? null : (
		<span className={styles.state} data-live={live ? "" : undefined}>
			{text}
		</span>
	);
}

type ToggleProps = {
	/** What it turns on. */
	readonly label: string;
	readonly on: boolean;
	readonly busy: boolean;
	readonly disabled: boolean;
	readonly onPress: () => void;
};

/** A round knob that says ON or OFF and stands on that side of its track. */
function Toggle({ label, on, busy, disabled, onPress }: ToggleProps) {
	const { t } = useMessages(messages);
	return (
		<button
			aria-busy={busy}
			aria-checked={on}
			aria-label={label}
			className={styles.toggle}
			disabled={disabled || busy}
			onClick={onPress}
			role="switch"
			type="button"
		>
			<span className={styles.knob}>{t(on ? "on" : "off")}</span>
		</button>
	);
}
