// What the camera sees: the newest boxes on an empty frame, the Hailo chip, and the sessions, newest first, each
// description with its seconds after the frame and the lines said after it. Never a picture.
import { IconButton } from "@earendil-works/elanor-react";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { ErrorLine, RefreshIcon, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import styles from "./camera-view.module.css";
import type { About, CameraKind, Chip, Frame, Say, Session, Sight, Thing } from "./contract.ts";
import { messages } from "./messages.ts";

type Props = ThingViewProps<typeof CameraKind, readonly ["sight"]>;

export function CameraScreen({ held }: Props) {
	const { t, locale } = useMessages(messages);
	const { sight } = held.data;
	if (!sight.ready) return <p className={styles.quiet}>{t("loading")}</p>;
	const { newest, live, online, sessions } = sight;
	return (
		<div className={styles.camera} data-camera={live ? "live" : "still"}>
			{online ? null : <p className={styles.bad}>{t("offline")}</p>}
			<div className={styles.columns}>
				<div className={styles.side}>
					<p>
						<strong>{t(live ? "now" : "lastFrame")}</strong>{" "}
						{newest === null ? null : (
							<span className={styles.quiet}>
								{newest.source} · {when(newest.t, locale)}
							</span>
						)}
					</p>
					<Boxes stale={!live} things={newest?.things ?? null} />
					<p className={styles.quiet}>{t("noPictures")}</p>
					<HailoChip held={held} loaded={sight.loaded} />
				</div>
				<section aria-label={t("sessions")} className={styles.sessions}>
					{sessions.length === 0 ? <p className={styles.quiet}>{t("nothing")}</p> : null}
					{sessions.map((session) => (
						<SessionView
							key={`${session.source} ${session.start}`}
							running={live && session.end === null && session.source === newest?.source}
							session={session}
						/>
					))}
				</section>
			</div>
		</div>
	);
}

/** How many colours boxes take (`data-tone` in the CSS): a label keeps its own everywhere. */
const TONES = 5;
function toneOf(label: string): number {
	let sum = 0;
	for (const char of label) sum = (sum * 31 + char.codePointAt(0)!) % 1_000_003;
	return sum % TONES;
}

const percent = (value: number) => `${Math.min(Math.max(value, 0), 1) * 100}%`;

type BoxesProps = { readonly things: readonly Thing[] | null; readonly small?: boolean; readonly stale?: boolean };

/** The boxes on an empty 16:9 frame; `small` without their labels. */
function Boxes({ things, small = false, stale = false }: BoxesProps) {
	const { t } = useMessages(messages);
	const list = things?.map(({ label, score }) => `${label} ${Math.round(score * 100)} %`).join(", ");
	return (
		<div
			aria-label={list ? t("boxes", list) : t(things === null && small ? "boxesGone" : "noBoxes")}
			className={styles.frame}
			data-stale={stale ? "" : undefined}
			role="img"
		>
			{things === null && !small ? <span className={styles.quiet}>{t("noBoxes")}</span> : null}
			{things?.map(({ label, score, x, y, w, h }, at) => (
				<div
					className={styles.box}
					data-tone={toneOf(label)}
					// Two dogs are two boxes: a box is its place among the frame's.
					// biome-ignore lint/suspicious/noArrayIndexKey: a frame's things have no id of their own
					key={at}
					style={{ insetInlineStart: percent(x), top: percent(y), width: percent(w), height: percent(h) }}
				>
					{small ? null : (
						<span className={styles.label}>
							{label} {score.toFixed(2)}
						</span>
					)}
				</div>
			))}
		</div>
	);
}

/** What to do about each fault. */
const FAULTS = {
	link: "faultLink",
	driver: "faultDriver",
	device: "faultDevice",
	answer: "faultAnswer",
} as const;

/** The chip's facts, in the order of the way to it: the first one not found is where to look. */
const FACTS = ["hat", "link", "driver", "architecture", "firmware", "runtime"] as const;

function HailoChip({ held, loaded }: { readonly held: Props["held"]; readonly loaded: Sight["loaded"] }) {
	const { t } = useMessages(messages);
	const read = held.can.read;
	const { online } = held.data.sight;
	const action = useAction(held);
	const [chip, setChip] = useState<Chip>();
	const ask = useEffectEvent(async (signal?: AbortSignal) => {
		if (read === undefined) return;
		const result = await action.overlap((ctx) =>
			read.chip({}, signal === undefined ? ctx : withAbortSignal(signal, ctx)),
		);
		if (result.kind === "done" && signal?.aborted !== true) setChip(result.value);
	});
	// Asked as the view opens and each time the Raspberry Pi comes back.
	useEffect(() => {
		if (!online) return;
		const gone = new AbortController();
		void ask(gone.signal);
		return () => gone.abort();
	}, [online]);
	const users = [...new Set(chip?.users.map(({ command }) => command))].join(", ");
	return (
		<section aria-label={t("chip")}>
			<div className={styles.head}>
				<h2 className={styles.title}>{t("chip")}</h2>
				<IconButton
					aria-label={t("refresh")}
					disabled={!online || action.pending}
					hierarchy="tertiary"
					onClick={() => void ask()}
				>
					<RefreshIcon />
				</IconButton>
			</div>
			<ErrorLine text={online ? action.error : undefined} />
			{chip === undefined ? null : (
				<>
					{chip.fault === null ? null : <p className={styles.bad}>{t(FAULTS[chip.fault])}</p>}
					{chip.error === null ? null : <p className={styles.bad}>{chip.error}</p>}
					<dl className={styles.facts}>
						{FACTS.map((fact) => (
							<div key={fact}>
								<dt className={styles.quiet}>{t(fact)}</dt>
								<dd>{chip[fact] ?? t("missing")}</dd>
							</div>
						))}
					</dl>
					{chip.device === null ? null : <p>{users === "" ? t("idle") : t("usedBy", users)}</p>}
					{/* A program that was killed never says it unloaded: loaded counts while someone holds the chip. */}
					{loaded === null || users === "" ? null : <p className={styles.quiet}>{t("loaded", loaded.models)}</p>}
				</>
			)}
		</section>
	);
}

function SessionView({ session, running }: { readonly session: Session; readonly running: boolean }) {
	const { t, locale } = useMessages(messages);
	const { source, start, last, frames, labels, described, says } = session;
	// One scale for the session, so a slow description stands out.
	const scale = Math.max(
		10,
		...described.flatMap(({ abouts }) =>
			abouts.flatMap((about) => [about.secs, ...about.says.map(({ secs }) => secs)]),
		),
	);
	return (
		<article aria-label={`${source} ${when(start, locale)}`} className={styles.session}>
			<h2 className={styles.title}>
				{source}{" "}
				<span className={styles.quiet}>
					{when(start, locale)} · {running ? t("running") : `${Math.round((last - start) / 1000)} s`} ·{" "}
					{t("frames", frames)}
				</span>
			</h2>
			{labels.length === 0 ? null : (
				<ul className={styles.labels}>
					{labels.map((label) => (
						<li data-tone={toneOf(label)} key={label}>
							{label}
						</li>
					))}
				</ul>
			)}
			{described.length === 0 && says.length === 0 ? <p className={styles.quiet}>{t("noDescription")}</p> : null}
			{described.map((frame) => (
				<Described frame={frame} key={frame.t} scale={scale} />
			))}
			{says.length === 0 ? null : (
				<div>
					<p className={styles.quiet}>{t("alone")}</p>
					<Said says={says} />
				</div>
			)}
		</article>
	);
}

function Described({ frame, scale }: { readonly frame: Frame; readonly scale: number }) {
	const { locale } = useMessages(messages);
	return (
		<div className={styles.described}>
			<div className={styles.thumb}>
				<Boxes small things={frame.things} />
				<span className={styles.quiet}>{new Date(frame.t).toLocaleTimeString(locale)}</span>
			</div>
			<div className={styles.words}>
				{frame.abouts.map((about) => (
					<div key={about.t}>
						<Line secs={about.secs} text={about.text} />
						<Lag about={about} scale={scale} />
						<Said says={about.says} />
					</div>
				))}
			</div>
		</div>
	);
}

function Said({ says }: { readonly says: readonly Say[] }) {
	return says.length === 0 ? null : (
		<div className={styles.said}>
			{says.map(({ t, text, secs }) => (
				<Line key={t} secs={secs} text={text} />
			))}
		</div>
	);
}

function Line({ text, secs }: { readonly text: string; readonly secs: number }) {
	const { t } = useMessages(messages);
	return (
		<p className={styles.line}>
			<span>{text}</span> <span className={styles.quiet}>{t("after", secs.toFixed(1))}</span>
		</p>
	);
}

/** The seconds from the frame to its description: before the model, to its first word, the rest; a tick per line said. */
function Lag({ about, scale }: { readonly about: About; readonly scale: number }) {
	const { t } = useMessages(messages);
	if (about.look === null) return null;
	const first = Math.min(about.first ?? 0, about.look);
	const before = Math.max(about.secs - about.look, 0);
	const rest = about.look - first;
	const words = t("timing", before.toFixed(1), first.toFixed(1), rest.toFixed(1));
	return (
		<div aria-label={words} className={styles.lag} role="img" title={words}>
			<span data-part="before" style={{ width: percent(before / scale) }} />
			<span data-part="first" style={{ width: percent(first / scale) }} />
			<span data-part="rest" style={{ width: percent(rest / scale) }} />
			{about.says.map((say) => (
				<i key={say.t} style={{ insetInlineStart: percent(say.secs / scale) }} />
			))}
		</div>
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
