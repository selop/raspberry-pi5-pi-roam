// Turning a use case on and off, wherever one shows: how it stands, and the button. What has to stop for it is asked about by name.
import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmPopover, ErrorLine, useAction, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { standingOf } from "../camera-program.ts";
import { type PiId, PiKind, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./switch.module.css";

const NOW = ["now"] as const;

type Props = {
	readonly workspace: WorkspaceId;
	readonly pi: PiId;
	readonly task: Task;
	/** Whether its results arrive now; left out where nobody knows. */
	readonly live?: boolean;
};

/** Nothing while the Raspberry Pi isn't there, or isn't the reader's to see. */
export function UseCaseSwitch({ workspace, pi, task, live }: Props) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, NOW);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const now = held?.data.now;
	if (now?.status !== "online" || now.snapshot === null) return null;
	const { is, next, stops, blocked, back } = standingOf(now.snapshot, task);
	const names = (units: readonly { readonly name: string }[]) => units.map(({ name }) => name).join(", ");
	const manage = held?.can.manage;
	const state = () => {
		if (is === "absent") return live === true ? t("useCaseLive") : t("noProgram");
		if (is === "on")
			return [
				t(live === false ? "useCaseWaiting" : "useCaseLive"),
				...(now.snapshot?.program?.pretend === true ? [t("madeUp")] : []),
			].join(" · ");
		if (live === true) return t("useCaseLive");
		return stops.length > 0 ? t("heldBy", names(stops)) : t("useCaseOff");
	};
	const act = t(is === "on" ? "deactivate" : "activate");
	const button = (onClick?: () => void) => (
		<Button density="compact" hierarchy="secondary" onClick={onClick} pending={action.pending}>
			{act}
		</Button>
	);
	const run = (ctx: Parameters<NonNullable<typeof manage>["runUseCases"]>[1]) =>
		manage!.runUseCases({ tasks: [...next], stops: [...stops] }, ctx);
	return (
		<div className={styles.switch} data-use-case={task} data-use-case-is={is}>
			<span className={styles.state} data-live={is === "on" || live === true ? "" : undefined}>
				{action.pending ? t("switching") : state()}
			</span>
			{manage === undefined || is === "absent" ? null : blocked.length > 0 ? (
				<span className={styles.state}>{t("blockedBy", blocked.join(", "))}</span>
			) : stops.length > 0 ? (
				<ConfirmPopover
					act={t("stopAct")}
					onConfirm={async (ctx) => void (await run(ctx))}
					text={t("stopText", names(stops))}
					title={t("stopTitle", names(stops))}
					trigger={button()}
				/>
			) : (
				button(() => void action.run(async (ctx) => void (await run(ctx))))
			)}
			{back.length === 0 ? null : <span className={styles.note}>{t("backText", names(back))}</span>}
			<ErrorLine text={action.error} />
		</div>
	);
}
