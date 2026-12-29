// A turn on its way through the voice assistant: the five stages with what each works on, the same on a time axis, and the
// turns before, any of which can be looked at again.
import { Button } from "@earendil-works/elanor-react";
import { NeurologyIcon, type ThingViewProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import type { PipelineKind } from "./contract.ts";
import { HeardIcon, MicIcon, SpeakerIcon, VoiceIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import styles from "./pipeline-view.module.css";
import type { Sentence, Turn } from "./schema.ts";
import { barsOf, isSaid, median, STAGES, type Stage, saidOf, spanOf, waitOf } from "./stages.ts";
import { Wave } from "./wave.tsx";

export const PIPELINE_READ = ["now", "past"] as const;

type Props = ThingViewProps<typeof PipelineKind, typeof PIPELINE_READ>;

/** How much of the sound a stage's own picture shows while the turn runs; then it shows all of it. */
const RECENT_MS = 4000;
/** How often a running turn's clocks move. */
const TICK_MS = 100;

const ICONS = { mic: MicIcon, stt: HeardIcon, think: NeurologyIcon, tts: VoiceIcon, speaker: SpeakerIcon };

export function PipelineScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const { now, past } = held.data;
	/** The start of the earlier turn someone picked; `null` follows the newest. */
	const [picked, setPicked] = useState<number | null>(null);
	const earlier = past.find(({ start }) => start === picked);
	const turn = earlier ?? now.turn;
	const live = now.live && earlier === undefined;
	const at = usePiTime(turn?.end ?? turn?.last ?? 0, live);
	if (!now.ready) return <p className={styles.quiet}>{t("loading")}</p>;
	// The two arrive one after the other: for a moment the newest turn may be among the earlier ones too.
	const { turn: newest } = now;
	const turns = newest === null ? past : [newest, ...past.filter(({ start }) => start !== newest.start)];
	return (
		<div className={styles.pipeline} data-pipeline={now.live ? "live" : "still"}>
			{now.online ? null : <p className={styles.bad}>{t("offline")}</p>}
			{turn === null ? (
				<p className={styles.quiet}>{t("nothing")}</p>
			) : (
				<>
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
							<StageCard at={at} key={stage} live={live} stage={stage} turn={turn} />
						))}
					</ol>
					<Wait past={past} turn={turn} />
					<Timeline at={at} live={live} turn={turn} />
				</>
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

/** The Raspberry Pi's clock while a turn runs: its newest record's time and what passed here since. Never backwards. */
function usePiTime(last: number, live: boolean): number {
	const [time, setTime] = useState(last);
	useEffect(() => {
		if (!live) return;
		const got = performance.now();
		const timer = setInterval(() => {
			const here = last + performance.now() - got;
			// Another turn, shown before, may have been later.
			setTime((before) => (before - here > 5000 ? here : Math.max(before, here)));
		}, TICK_MS);
		return () => clearInterval(timer);
	}, [last, live]);
	return live && time - last < 5000 ? Math.max(time, last) : last;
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

type StageProps = { readonly turn: Turn; readonly stage: Stage; readonly at: number; readonly live: boolean };

function StageCard({ turn, stage, at, live }: StageProps) {
	const { t } = useMessages(messages);
	const seconds = useSeconds();
	const span = spanOf(turn, stage);
	const state = span === null ? "waiting" : span.to === null && live ? "working" : "done";
	const Icon = ICONS[stage];
	return (
		<li aria-label={t(stage)} className={styles.stage} data-stage={stage} data-state={state}>
			<h2 className={styles.title}>
				<Icon />
				<span>{t(stage)}</span>
			</h2>
			<p className={styles.facts}>
				<span className={styles.quiet}>{byWhat(turn, stage) ?? t(state)}</span>
				<strong>{span === null ? null : seconds((span.to ?? at) - span.from)}</strong>
			</p>
			<Work at={at} live={live} stage={stage} turn={turn} />
		</li>
	);
}

/** The engine or the device that does a stage's work, where the assistant names it. */
function byWhat({ engine, sentences, output }: Turn, stage: Stage): string | null {
	if (stage === "speaker") return output;
	if (stage === "stt") return engine;
	return stage === "tts" ? (sentences.findLast((each) => each.engine !== null)?.engine ?? null) : null;
}

/** What a stage works on. */
function Work({ turn, stage, at, live }: StageProps): ReactNode {
	const { t } = useMessages(messages);
	switch (stage) {
		case "mic": {
			const until = live && turn.paused === null ? at : (turn.paused ?? at);
			return (
				<>
					<Wave from={live ? until - RECENT_MS : (turn.mic?.from ?? until)} loudness={turn.mic} to={until} />
					{turn.endedBy === null ? null : <p className={styles.quiet}>{t("endedBy", turn.endedBy)}</p>}
				</>
			);
		}
		case "stt":
			if (turn.words !== "") return <p data-partial={turn.heard === null ? "" : undefined}>{turn.words}</p>;
			return turn.heard === null ? null : <p className={styles.quiet}>{t("noWords")}</p>;
		case "think":
			return null;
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
		case "speaker": {
			const sounding = turn.sentences.findLast(({ play }) => play !== null);
			const ended = sounding?.played ?? turn.end ?? at;
			const until = live && sounding?.played === null ? at : ended;
			return (
				<>
					<Wave
						from={live ? until - RECENT_MS : (turn.speaker?.from ?? until)}
						loudness={turn.speaker}
						to={until}
					/>
					{sounding === undefined ? null : <p>{sounding.text}</p>}
				</>
			);
		}
	}
}

const isMade = ({ made, played }: Sentence) => made !== null || played !== null;

/** The number people feel: how long it was silent after they spoke. */
function Wait({ turn, past }: { readonly turn: Turn; readonly past: readonly Turn[] }) {
	const { t, locale } = useMessages(messages);
	const wait = waitOf(turn);
	if (wait === null) return null;
	const said = (ms: number) =>
		(ms / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
	const others = past.filter((each) => each !== turn).flatMap((each) => waitOf(each) ?? []);
	const usual = median(others);
	return (
		<p>
			<strong>{t("wait", said(wait))}</strong>{" "}
			{usual === null ? null : <span className={styles.quiet}>{t("usual", said(usual), others.length)}</span>}
		</p>
	);
}

/** The turn on a time axis: a lane per stage, a bar while it worked, loudness where there is sound. */
function Timeline({ turn, at, live }: { readonly turn: Turn; readonly at: number; readonly live: boolean }) {
	const { t } = useMessages(messages);
	const seconds = useSeconds();
	const { start } = turn;
	const end = Math.max(turn.end ?? at, start + 1000);
	// A running turn grows into its axis in steps, so that the bars don't shrink all the time.
	const whole = live ? Math.ceil((end - start) / 5000) * 5000 : end - start;
	const place = (from: number, to: number) => ({
		insetInlineStart: `${(Math.max(from - start, 0) / whole) * 100}%`,
		width: `${(Math.max(to - Math.max(from, start), 0) / whole) * 100}%`,
	});
	const every = TICKS_S.find((step) => whole / 1000 / step <= 10) ?? 60;
	const ticks = Array.from({ length: Math.floor(whole / 1000 / every) + 1 }, (_, n) => n * every);
	return (
		<section aria-label={t("timeline")}>
			<h2 className={styles.title}>{t("timeline")}</h2>
			<div className={styles.lanes}>
				{STAGES.map((stage) => {
					const span = spanOf(turn, stage);
					const bars =
						stage === "tts" || stage === "speaker"
							? barsOf(turn, stage).map((bar) => ({ ...bar, to: bar.to ?? end }))
							: span === null
								? []
								: [
										{
											from: span.from,
											to: span.to ?? end,
											text: stage === "stt" ? turn.words : "",
											filler: false,
										},
									];
					const loudness = stage === "mic" ? turn.mic : stage === "speaker" ? turn.speaker : null;
					return (
						<div className={styles.lane} data-stage={stage} key={stage}>
							<span className={styles.quiet}>{t(stage)}</span>
							<div className={styles.track}>
								{bars.map(({ from, to, text, filler }) => (
									<span
										className={styles.bar}
										data-filler={filler ? "" : undefined}
										key={`${from} ${text}`}
										style={place(from, to)}
										title={[text, seconds(to - from)].filter(Boolean).join(" · ")}
									/>
								))}
								{loudness === null ? null : <Wave from={start} loudness={loudness} to={start + whole} />}
								{live ? <i style={{ insetInlineStart: `${((at - start) / whole) * 100}%` }} /> : null}
							</div>
						</div>
					);
				})}
				<div aria-hidden="true" className={styles.lane}>
					<span />
					<div className={styles.axis}>
						{ticks.map((tick) => (
							<span key={tick} style={{ insetInlineStart: `${((tick * 1000) / whole) * 100}%` }}>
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
