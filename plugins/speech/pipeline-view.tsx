// A turn on its way through the voice assistant: the five stages with what each works on, the same on a time axis, and the
// turns before, any of which can be looked at again.
import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, NeurologyIcon, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { Glide } from "./clock.ts";
import type { PipelineKind } from "./contract.ts";
import { Frames, useDraw } from "./frames.tsx";
import { HeardIcon, MicIcon, SpeakerIcon, VoiceIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import styles from "./pipeline-view.module.css";
import { BIN_MS, type Sentence, STAGES, type Stage, type Turn } from "./schema.ts";
import { StageView } from "./stage-view.tsx";
import { type Bar, barsOf, isSaid, median, type Span, saidOf, spanOf, waitOf } from "./stages.ts";
import { type Shown, Wave, WholeWave } from "./wave.tsx";
import { paceOf } from "./words.ts";

export const PIPELINE_READ = ["now", "past"] as const;

type Props = ThingViewProps<typeof PipelineKind, typeof PIPELINE_READ>;

/** How much of the sound a stage's own picture shows while the turn runs; then it shows all of it. */
const RECENT_MS = 4000;

const ICONS = { mic: MicIcon, stt: HeardIcon, think: NeurologyIcon, tts: VoiceIcon, speaker: SpeakerIcon };

export function PipelineScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const { now, past } = held.data;
	/** The start of the earlier turn someone picked; `null` follows the newest. */
	const [picked, setPicked] = useState<number | null>(null);
	const earlier = past.find(({ start }) => start === picked);
	const turn = earlier ?? now.turn;
	const live = now.live && earlier === undefined;
	if (!now.ready) return <p className={styles.quiet}>{t("loading")}</p>;
	// The two arrive one after the other: for a moment the newest turn may be among the earlier ones too.
	const { turn: newest } = now;
	const turns = newest === null ? past : [newest, ...past.filter(({ start }) => start !== newest.start)];
	return (
		<div className={styles.pipeline} data-pipeline={now.live ? "live" : "still"}>
			{now.online ? <TalkButton held={held} /> : <p className={styles.bad}>{t("offline")}</p>}
			{turn === null ? (
				<p className={styles.quiet}>{t("nothing")}</p>
			) : (
				<Frames live={live} turn={turn}>
					<header className={styles.head}>
						<p>
							<strong className={styles.status} data-live={live ? "" : undefined}>
								{t(live ? "live" : earlier === undefined ? "latest" : "earlier")}
							</strong>{" "}
							<About turn={turn} live={live} />
						</p>
						{earlier === undefined ? null : (
							<Button hierarchy="secondary" onClick={() => setPicked(null)}>
								{t("backToLatest")}
							</Button>
						)}
					</header>
					<ol aria-label={t("stages")} className={styles.stages}>
						{STAGES.map((stage) => (
							<StageCard key={stage} live={live} stage={stage} turn={turn} />
						))}
					</ol>
					<StageView key={turn.start} live={live} pace={paceOf(turns)} turn={turn} />
					<Wait past={past} turn={turn} />
					<Timeline live={live} turn={turn} />
				</Frames>
			)}
			{turns.length < 2 ? null : (
				<section aria-label={t("turns")}>
					<h2 className={styles.title}>{t("turns")}</h2>
					<ul className={styles.turns}>
						{turns.map((each) => (
							<li key={each.start}>
								<TurnRow
									onPick={() => setPicked(each === now.turn ? null : each.start)}
									shown={each === turn}
									turn={each}
								/>
							</li>
						))}
					</ul>
				</section>
			)}
			<p className={styles.quiet}>{t("noSound")}</p>
		</div>
	);
}

/** Makes the starter's assistant listen, and stops it while a turn runs; for those who may. */
function TalkButton({ held }: Pick<Props, "held">) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const may = held.can.listen;
	if (may === undefined) return null;
	const { live } = held.data.now;
	return (
		<div className={styles.talk}>
			<Button
				hierarchy={live ? "secondary" : "primary"}
				onClick={() => void action.run((ctx) => may.talk({ on: !live }, ctx))}
				pending={action.pending}
			>
				{t(live ? "stop" : "talk")}
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}

function useSeconds(): (ms: number) => string {
	const { t, locale } = useMessages(messages);
	return (ms) =>
		t(
			"seconds",
			(Math.max(ms, 0) / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
		);
}

function About({ turn, live }: { readonly turn: Turn; readonly live: boolean }) {
	const { t, locale } = useMessages(messages);
	const facts = [
		new Date(turn.start).toLocaleTimeString(locale),
		turn.by === null ? "" : t("startedBy", turn.by),
		turn.why ?? (turn.end === null && !live ? t("cut") : ""),
	];
	return <span className={styles.quiet}>{facts.filter(Boolean).join(" · ")}</span>;
}

type StageProps = { readonly turn: Turn; readonly stage: Stage; readonly live: boolean };

/** How long a stage has worked, counted on while it does. */
function Lasted({ span: { from, to } }: { readonly span: Span }) {
	const seconds = useSeconds();
	const shown = useRef<HTMLElement>(null);
	useDraw((at) => {
		const text = seconds(Math.min(to ?? at, Math.max(at, from)) - from);
		if (shown.current !== null && shown.current.textContent !== text) shown.current.textContent = text;
	});
	return <strong ref={shown} />;
}

function StageCard({ turn, stage, live }: StageProps) {
	const { t } = useMessages(messages);
	const span = spanOf(turn, stage);
	const failures = turn.failed.filter((each) => each.stage === stage);
	const working = span !== null && span.to === null && live;
	const state = failures.length > 0 ? "failed" : span === null ? "waiting" : working ? "working" : "done";
	const Icon = ICONS[stage];
	return (
		<li aria-label={t(stage)} className={styles.stage} data-stage={stage} data-state={state}>
			<h2 className={styles.title}>
				<Icon />
				<span>{t(stage)}</span>
			</h2>
			<p className={styles.facts}>
				<span className={styles.quiet}>{byWhat(turn, stage) ?? t(state)}</span>
				{span === null ? null : <Lasted span={span} />}
			</p>
			{failures.length === 0 ? null : (
				<p className={styles.bad} role="alert">
					{[...new Set(failures.map(({ text }) => text || t("failed")))].join(" · ")}
				</p>
			)}
			<Work live={live} stage={stage} turn={turn} />
		</li>
	);
}

/** The engine or the device that does a stage's work, where the assistant names it. */
function byWhat({ engine, sentences, output }: Turn, stage: Stage): string | null {
	if (stage === "speaker") return output;
	if (stage === "stt") return engine;
	return stage === "tts" ? (sentences.findLast((each) => each.engine !== null)?.engine ?? null) : null;
}

/** The part of a sound its stage's card shows: the last seconds up to now or to its end, then all of it. */
function shownOf(loudness: Turn["mic"], end: number | null, live: boolean): (at: number) => Shown {
	return (at) => {
		const to = Math.min(at, end ?? at);
		if (live || loudness === null) return { from: to - RECENT_MS, to, key: "recent" };
		return { from: loudness.from, to: end ?? loudness.from + loudness.values.length * BIN_MS, key: "all" };
	};
}

/** What a stage works on. */
function Work({ turn, stage, live }: StageProps): ReactNode {
	const { t } = useMessages(messages);
	switch (stage) {
		case "mic":
			return (
				<>
					<Wave loudness={turn.mic} shown={shownOf(turn.mic, turn.paused ?? turn.end, live)} />
					{turn.endedBy === null ? null : <p className={styles.quiet}>{t("endedBy", turn.endedBy)}</p>}
				</>
			);
		case "stt":
			if (turn.words !== "") {
				return (
					<p className={styles.words} data-partial={turn.heard === null ? "" : undefined} title={turn.words}>
						{turn.words}
					</p>
				);
			}
			return turn.heard === null ? null : <p className={styles.quiet}>{t("noWords")}</p>;
		case "think":
			return turn.doing.length === 0 ? null : (
				<ul className={styles.sentences}>
					{turn.doing.slice(-4).map(({ t: at, text }) => (
						<li data-made="" key={`${at} ${text}`} title={text}>
							{text}
						</li>
					))}
				</ul>
			);
		case "tts": {
			const { sentences } = turn;
			const mine = sentences.filter(({ make }) => make !== null);
			if (mine.length === 0) return null;
			return (
				<>
					<ul className={styles.sentences}>
						{mine.slice(-4).map((sentence, n) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a turn may say the same sentence twice
							<li data-made={isMade(sentence) ? "" : undefined} key={n} title={sentence.text}>
								{isSaid(turn, sentence) ? sentence.text : <s>{sentence.text}</s>}
							</li>
						))}
					</ul>
					<p className={styles.quiet}>{t("made", mine.filter(isMade).length, mine.length)}</p>
				</>
			);
		}
		case "speaker":
			return <Wave loudness={turn.speaker} shown={shownOf(turn.speaker, turn.end, live)} />;
	}
}

const isMade = ({ made, played }: Sentence) => made !== null || played !== null;

/** The number people feel: how long it was silent after they spoke. */
function Wait({ turn, past }: { readonly turn: Turn; readonly past: readonly Turn[] }) {
	const { t, locale } = useMessages(messages);
	const wait = waitOf(turn);
	// Its line is there from the start: what is below must not move when the answer begins.
	if (wait === null) return <p aria-hidden="true">{"\u00a0"}</p>;
	const said = (ms: number) =>
		(ms / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
	const others = past.filter((each) => each !== turn).flatMap((each) => waitOf(each) ?? []);
	const usual = median(others);
	return (
		<p className={styles.wait}>
			<strong>{t("wait", said(wait))}</strong>{" "}
			{usual === null ? null : <span className={styles.quiet}>{t("usual", said(usual), others.length)}</span>}
		</p>
	);
}

/** What the thinking did, in a line. */
const workedOn = ({ doing }: Turn) => doing.map(({ text }) => text).join(", ");

/** The recording in two: while they spoke, and the quiet after it that had to say they were done. */
function listened({ spoken }: Turn, { from, to }: Span, more: string): Bar[] {
	if (spoken === null || spoken <= from) return [{ from, to, text: "", filler: false }];
	return [
		{ from, to: spoken, text: "", filler: false },
		{ from: spoken, to, text: more, filler: true },
	];
}

/** A place on the axis, in ms since the turn began; the CSS sets it against the axis's length (`--whole`). */
const placed = (from: number, to = from) => ({ "--from": from, "--to": to }) as CSSProperties;
/** Where a bar ends that is still growing: far off, since nothing after now is shown. */
const OPEN_MS = 3_600_000;

/** The turn on a time axis: a lane per stage, a bar while it worked, loudness where there is sound. */
function Timeline({ turn, live }: { readonly turn: Turn; readonly live: boolean }) {
	const { t } = useMessages(messages);
	const seconds = useSeconds();
	const { start } = turn;
	const lasted = Math.max((turn.end ?? turn.last) - start, 1000);
	// A running turn grows into its axis in steps, so that the bars don't shrink all the time.
	const whole = live ? Math.ceil((lasted + 500) / 5000) * 5000 : lasted;
	const lanes = useRef<HTMLDivElement>(null);
	const [axis] = useState(() => new Glide());
	useDraw((at, passed) => {
		lanes.current?.style.setProperty("--whole", axis.to(whole, `${whole}`, passed).toFixed(1));
		lanes.current?.style.setProperty("--at", (at - start).toFixed(1));
	});
	const every = TICKS_S.find((step) => whole / 1000 / step <= 10) ?? 60;
	const ticks = Array.from({ length: Math.floor(whole / 1000 / every) + 1 }, (_, n) => n * every);
	return (
		<section aria-label={t("timeline")}>
			<h2 className={styles.title}>{t("timeline")}</h2>
			<div className={styles.lanes} data-live={live ? "" : undefined} ref={lanes}>
				{STAGES.map((stage) => {
					const span = spanOf(turn, stage);
					const bars =
						stage === "tts" || stage === "speaker"
							? barsOf(turn, stage)
							: span === null
								? []
								: stage === "mic"
									? listened(turn, span, t("moreWords"))
									: [{ ...span, text: stage === "stt" ? turn.words : workedOn(turn), filler: false }];
					const loudness = stage === "mic" ? turn.mic : stage === "speaker" ? turn.speaker : null;
					return (
						<div className={styles.lane} data-stage={stage} key={stage}>
							<span className={styles.quiet}>{t(stage)}</span>
							<div className={styles.track}>
								<div className={styles.sofar}>
									{bars.map(({ from, to, text, filler }, n) => (
										<span
											className={styles.bar}
											data-filler={filler ? "" : undefined}
											// biome-ignore lint/suspicious/noArrayIndexKey: a turn's bars only ever get more
											key={n}
											style={placed(from - start, (to ?? from + OPEN_MS) - start)}
											title={[text, to === null ? "" : seconds(to - from)].filter(Boolean).join(" · ")}
										/>
									))}
									{loudness === null ? null : (
										<div
											className={styles.sound}
											style={placed(
												loudness.from - start,
												loudness.from - start + loudness.values.length * BIN_MS,
											)}
										>
											<WholeWave loudness={loudness} />
										</div>
									)}
								</div>
								<i />
							</div>
						</div>
					);
				})}
				<div aria-hidden="true" className={styles.lane}>
					<span />
					<div className={styles.axis}>
						{ticks.map((tick) => (
							<span key={tick} style={placed(tick * 1000)}>
								{tick}
							</span>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

/** The axis's possible steps, in seconds. */
const TICKS_S = [1, 2, 5, 10, 30, 60];

type RowProps = { readonly turn: Turn; readonly shown: boolean; readonly onPick: () => void };

function TurnRow({ turn, shown, onPick }: RowProps) {
	const { t, locale } = useMessages(messages);
	const seconds = useSeconds();
	const wait = waitOf(turn);
	const said = saidOf(turn);
	return (
		<button aria-pressed={shown} className={styles.turn} onClick={onPick} type="button">
			<span className={styles.quiet}>{new Date(turn.start).toLocaleTimeString(locale)}</span>
			<span>
				<span>{turn.words || t("noWords")}</span>
				{said === "" ? null : <span className={styles.quiet}>{said}</span>}
			</span>
			<span className={styles.quiet}>{wait === null ? turn.why : seconds(wait)}</span>
		</button>
	);
}
