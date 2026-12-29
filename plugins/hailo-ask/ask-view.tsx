// A question field, what the camera needs to answer, and the answers so far, the newest first.
import { Button, Input } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type ThingViewProps, useAction, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, useState } from "react";
import { type PiId, PiKind } from "../raspi/contract.ts";
import { UseCaseSwitch } from "../raspi/sight/switch.tsx";
import styles from "./ask-view.module.css";
import type { Answer, CameraKind } from "./contract.ts";
import { messages } from "./messages.ts";

const NOW = ["now"] as const;

export function AskScreen({ held, workspace }: ThingViewProps<typeof CameraKind, readonly ["asked"]>) {
	const { t } = useMessages(messages);
	const { ready, online, pi, answers } = held.data.asked;
	const mayAsk = held.can.question;
	const action = useAction(held);
	const [question, setQuestion] = useState("");
	if (!ready) return <p className={styles.quiet}>{t("loading")}</p>;
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const asked = question.trim();
		if (asked === "" || mayAsk === undefined) return;
		const result = await action.run((ctx) => mayAsk.ask({ question: asked }, ctx));
		// Answered: it is the newest below, and the field is free, unless the person typed on.
		if (result.kind === "done") setQuestion((now) => (now.trim() === asked ? "" : now));
	};
	return (
		<div className={styles.ask} data-ask={action.pending ? "asking" : "ready"}>
			{mayAsk === undefined ? null : (
				<form className={styles.form} onSubmit={submit}>
					<Input
						aria-label={t("question")}
						maxLength={300}
						onChange={(event) => setQuestion(event.currentTarget.value)}
						placeholder={t("placeholder")}
						value={question}
					/>
					<Button
						disabled={!online || question.trim() === ""}
						hierarchy="primary"
						pending={action.pending}
						type="submit"
					>
						{t("ask")}
					</Button>
				</form>
			)}
			{/* Below the field: it stays where it is while the Raspberry Pi is being reached. */}
			{online ? null : <p className={styles.bad}>{t("offline")}</p>}
			{pi === null || !online ? null : <Program pi={pi} workspace={workspace} />}
			{action.pending ? <output className={styles.quiet}>{t("asking")}</output> : null}
			<ErrorLine text={action.error} />
			<section aria-label={t("answers")} className={styles.answers}>
				{answers.length === 0 ? <p className={styles.quiet}>{t("none")}</p> : null}
				{answers.map((answer) => (
					<AnswerRow answer={answer} key={answer.ask} />
				))}
			</section>
			<p className={styles.quiet}>{t("noPictures")}</p>
		</div>
	);
}

/** What the camera program lacks to answer, and the button that starts it; nothing where all is well or nobody knows. */
function Program({ pi, workspace }: { readonly pi: PiId; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, NOW);
	const snapshot = hold.kind === "ready" ? hold.held.data.now.snapshot : null;
	if (snapshot === null) return null;
	const { program } = snapshot;
	if (program === null) return <p className={styles.bad}>{t("noProgram")}</p>;
	const answers = program.pretend || /(^|\s)--vlm[ =]/.test(program.options);
	if (program.active === "active") return answers ? null : <p className={styles.bad}>{t("noVlm")}</p>;
	return (
		<div>
			<p className={styles.quiet}>{t("notRunning")}</p>
			<UseCaseSwitch pi={pi} task="detection" workspace={workspace} />
		</div>
	);
}

function AnswerRow({ answer: { question, text, frame, secs, saw } }: { readonly answer: Answer }) {
	const { t, locale } = useMessages(messages);
	return (
		<article aria-label={question} className={styles.answer}>
			<p className={styles.question}>{question}</p>
			<p className={text === null ? styles.bad : styles.words}>{text ?? t("noModel")}</p>
			<p className={styles.quiet}>
				{[
					when(frame, locale),
					t("took", secs.toFixed(1)),
					...(saw.length === 0 ? [] : [t("saw", saw.join(", "))]),
				].join(" · ")}
			</p>
		</article>
	);
}

function when(at: number, locale: string | undefined): string {
	const today = new Date().toDateString() === new Date(at).toDateString();
	return new Date(at).toLocaleString(locale, {
		...(today ? {} : { day: "numeric", month: "short" }),
		hour: "2-digit",
		minute: "2-digit",
	});
}
