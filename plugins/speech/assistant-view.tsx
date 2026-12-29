// The starter's assistant above its turns: Talk and Stop while it is ready, and otherwise what it lacks, with the button that helps.
import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ConfirmSheet,
	ErrorLine,
	type ThingViewProps,
	useAction,
	useMessages,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { sameUnit } from "../raspi/camera-program.ts";
import { type PiId, PiKind } from "../raspi/contract.ts";
import { ASSISTANT, standingOf } from "./assistant.ts";
import type { PipelineKind } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pipeline-view.module.css";

type Held = ThingViewProps<typeof PipelineKind, readonly ["now", "past"]>["held"];
type Props = { readonly held: Held; readonly workspace: WorkspaceId };

const READ = ["now"] as const;
/** The turn a press begins shows within a second; after this nothing came of it. */
const PRESSED_MS = 5000;

export function Assistant({ held, workspace }: Props) {
	const { pi } = held.data.now;
	return pi === null ? null : <OnPi held={held} pi={pi} workspace={workspace} />;
}

function OnPi({ held, workspace, pi }: Props & { readonly pi: PiId }) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, READ);
	const monitor = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(monitor);
	const [asking, setAsking] = useState(false);
	/** The sample there was when it was started: until the next one nobody knows how that went. */
	const [started, setStarted] = useState<number>();
	const snapshot = monitor?.data.now.snapshot ?? null;
	// Without the monitor's own numbers the button is all there is; it says itself when nobody listens.
	if (monitor === undefined || snapshot === null) return hold.kind === "loading" ? null : <Talk held={held} />;
	const standing = standingOf(snapshot);
	const manage = monitor.can.manage;
	if (standing.is === "ready" || held.data.now.live) return <Talk held={held} />;
	if (standing.is === "absent")
		return held.data.now.turn === null ? <p className={styles.quiet}>{t("noAssistant")}</p> : null;
	if (standing.is === "unwatched")
		return (
			<Row error={action.error} text={t("unwatched")}>
				{manage === undefined ? null : (
					<Button
						hierarchy="primary"
						onClick={() =>
							void action.run((ctx) =>
								manage.configure(
									{ services: [...snapshot.services.map(({ name, user }) => ({ name, user })), ASSISTANT] },
									ctx,
								),
							)
						}
						pending={action.pending}
					>
						{t("watch")}
					</Button>
				)}
			</Row>
		);
	if (standing.is === "loading") return <Row text={t("loadingModels")} />;
	const { failed, camera, others } = standing;
	const start = async (ctx: Parameters<NonNullable<typeof manage>["restart"]>[1]) => {
		if (camera) await manage!.runUseCases({ tasks: [], stops: [] }, ctx);
		// Turning the last view off starts whoever stood aside for it: often the assistant, already.
		if (!camera || !snapshot.aside.some((unit) => sameUnit(unit, ASSISTANT))) await manage!.restart(ASSISTANT, ctx);
		setStarted(snapshot.at);
	};
	const busy = action.pending || (started !== undefined && snapshot.at <= started);
	const why = camera
		? t("cameraHas")
		: others.length > 0
			? t("otherHas", others.join(", "))
			: t(failed ? "broken" : "off");
	return (
		<Row error={action.error} text={busy ? t("starting") : why}>
			{manage === undefined || others.length > 0 ? null : (
				<Button
					hierarchy="primary"
					onClick={() => (camera ? setAsking(true) : void action.run(start))}
					pending={busy}
				>
					{t("start")}
				</Button>
			)}
			{asking ? (
				<ConfirmSheet
					act={t("stopCameraAct")}
					onClose={() => setAsking(false)}
					onConfirm={start}
					text={t("stopCameraText")}
					title={t("stopCamera")}
				/>
			) : null}
		</Row>
	);
}

type RowProps = {
	readonly text: string;
	readonly error?: Parameters<typeof ErrorLine>[0]["text"];
	readonly children?: ReactNode;
};

function Row({ text, error, children }: RowProps) {
	return (
		<div className={styles.talk}>
			{children}
			<p className={styles.quiet}>{text}</p>
			<ErrorLine text={error} />
		</div>
	);
}

/** Makes it listen, and stops it while a turn runs; for those who may. */
function Talk({ held }: Pick<Props, "held">) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { live, turn } = held.data.now;
	/** The newest turn when Talk was pressed: the button waits for the next one. */
	const [pressed, setPressed] = useState<{ readonly after: number | null }>();
	const waiting = pressed !== undefined && !live && (turn?.start ?? null) === pressed.after;
	useEffect(() => {
		if (pressed === undefined) return;
		const timer = setTimeout(() => setPressed(undefined), PRESSED_MS);
		return () => clearTimeout(timer);
	}, [pressed]);
	const may = held.can.listen;
	if (may === undefined) return null;
	const press = () =>
		void action.run(async (ctx) => {
			await may.talk({ on: !live }, ctx);
			if (!live) setPressed({ after: turn?.start ?? null });
		});
	return (
		<div className={styles.talk}>
			<Button hierarchy={live ? "secondary" : "primary"} onClick={press} pending={action.pending || waiting}>
				{t(live ? "stop" : "talk")}
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}
