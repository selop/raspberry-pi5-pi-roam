// A Pi now: its connection, the numbers with their last 30 minutes, its busiest processes, its services with Restart,
// its alarms, and the services' log. While it is away the last sample stays, faded.
import { Button } from "@earendil-works/elanor-react";
import { formatBytes } from "@earendil-works/pi-roam/v1";
import { ConfirmPopover, type ThingViewProps, useMessages, useWatch } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { SAG } from "./alarms.ts";
import type { LogLine, PiKind, Point, Service, Snapshot } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pi-view.module.css";

export const PI_READ = ["settings", "now", "history", "alarms"] as const;

type Held = ThingViewProps<typeof PiKind, typeof PI_READ>["held"];

export function PiScreen({ held }: ThingViewProps<typeof PiKind, typeof PI_READ>) {
	const { t, locale } = useMessages(messages);
	const { now, alarms, settings } = held.data;
	const { snapshot } = now;
	const logs = held.can.logs;
	const cameraGone = alarms.find(({ kind }) => kind === "camera")?.cleared === false;
	const line =
		now.status === "online" && snapshot !== null
			? t("upFor", duration(snapshot.uptime, locale))
			: now.down === null
				? ""
				: t("downSince", when(now.down, locale));
	return (
		<div className={styles.pi} data-raspi={now.status}>
			<header>
				<p className={styles.status} data-status={now.status}>
					{t(now.status)} <span className={styles.quiet}>{line}</span>
				</p>
				<p className={styles.quiet}>
					{[snapshot?.host || settings?.host, snapshot?.model].filter(Boolean).join(" · ")}
				</p>
				{now.error === null ? null : <p className={styles.bad}>{now.error}</p>}
			</header>
			{snapshot === null ? null : (
				<div className={styles.sample} data-stale={now.status === "online" ? undefined : ""}>
					<Numbers history={held.data.history} hot={settings?.hot} snapshot={snapshot} />
					{cameraGone ? <p className={styles.bad}>{t("cameraGone")}</p> : null}
					<Services held={held} services={snapshot.services} />
					<Section title={t("processes")}>
						<ul className={styles.list}>
							{snapshot.processes.map(({ pid, cpu, command }) => (
								<li className={styles.row} key={pid}>
									<span className={styles.figure}>{Math.round(cpu)} %</span>
									<span className={styles.grow}>{command}</span>
									<span className={styles.quiet}>{pid}</span>
								</li>
							))}
						</ul>
					</Section>
				</div>
			)}
			<Section title={t("alarms")}>
				{alarms.length === 0 ? (
					<p className={styles.quiet}>{t("noAlarms")}</p>
				) : (
					<ul className={styles.list}>
						{alarms.slice(0, 10).map(({ at, kind, detail, cleared }) => (
							<li className={styles.row} key={`${at} ${kind} ${cleared}`}>
								<time className={styles.quiet}>{when(at, locale)}</time>
								<span className={cleared ? styles.grow : `${styles.grow} ${styles.bad}`}>
									{kind}: {cleared ? t("cleared") : detail}
								</span>
							</li>
						))}
					</ul>
				)}
			</Section>
			{logs === undefined ? null : <Log log={logs.log} />}
		</div>
	);
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
	return (
		<section aria-label={title}>
			<h2 className={styles.title}>{title}</h2>
			{children}
		</section>
	);
}

type NumbersProps = {
	readonly snapshot: Snapshot;
	readonly history: readonly Point[];
	readonly hot: number | undefined;
};

function Numbers({ snapshot, history, hot = Number.POSITIVE_INFINITY }: NumbersProps) {
	const { t } = useMessages(messages);
	const { cpu, load, memory, temperature, throttled, voltage, fan, disk, cameras, cameraUsers } = snapshot;
	const slowed = throttled !== null && throttled.now.length > 0;
	return (
		<dl className={styles.numbers}>
			<Figure label={t("cpu")} note={t("load", load.toFixed(2))} value={cpu === null ? "…" : `${cpu} %`}>
				<Sparkline max={100} values={history.map((point) => point.cpu)} />
			</Figure>
			<Figure label={t("memory")} value={t("of", formatBytes(memory.used), formatBytes(memory.total))}>
				<Sparkline max={100} values={history.map((point) => point.memory)} />
			</Figure>
			{temperature === null ? null : (
				<Figure bad={temperature >= hot} label={t("temperature")} value={`${temperature} °C`}>
					<Sparkline values={history.map((point) => point.temperature)} />
				</Figure>
			)}
			{throttled === null ? null : (
				<Figure
					bad={slowed}
					label={t("throttling")}
					value={
						slowed
							? t("throttledNow", throttled.now.join(", "))
							: throttled.past.length > 0
								? t("throttledPast", throttled.past.join(", "))
								: t("none")
					}
				/>
			)}
			{voltage === null ? null : <Figure bad={voltage < SAG} label={t("power")} value={`${voltage.toFixed(2)} V`} />}
			{fan === null ? null : <Figure label={t("fan")} value={`${fan} rpm`} />}
			{cameras === null ? null : (
				<Figure
					label={t("camera")}
					note={
						cameras.length === 0
							? undefined
							: cameraUsers.length === 0
								? t("cameraFree")
								: t("cameraUsed", cameraUsers.join(", "))
					}
					value={
						cameras.map(({ name, size }) => (size === null ? name : `${name} · ${size}`)).join(", ") ||
						t("noCamera")
					}
				/>
			)}
			<Figure label={t("disk")} value={t("of", formatBytes(disk.used), formatBytes(disk.size))} />
		</dl>
	);
}

type FigureProps = {
	readonly label: string;
	readonly value: string;
	readonly note?: string;
	readonly bad?: boolean;
	readonly children?: ReactNode;
};

function Figure({ label, value, note, bad = false, children }: FigureProps) {
	return (
		<div className={styles.number}>
			<dt className={styles.quiet}>{label}</dt>
			<dd className={bad ? styles.bad : undefined}>
				{value} {note === undefined ? null : <span className={styles.quiet}>{note}</span>}
				{children}
			</dd>
		</div>
	);
}

const WIDTH = 120;
const HEIGHT = 20;

/** The values as a line, from 0 to `max`, or between their own ends without one. */
function Sparkline({ values, max }: { readonly values: readonly (number | null)[]; readonly max?: number }) {
	const known = values.filter((value) => value !== null);
	if (known.length < 2) return null;
	const bottom = max === undefined ? Math.min(...known) : 0;
	const span = Math.max((max ?? Math.max(...known)) - bottom, 1);
	const step = WIDTH / (values.length - 1);
	const points = values.flatMap((value, at) =>
		value === null
			? []
			: [`${(at * step).toFixed(1)},${(HEIGHT - 1 - ((value - bottom) / span) * (HEIGHT - 2)).toFixed(1)}`],
	);
	return (
		<svg aria-hidden="true" className={styles.line} preserveAspectRatio="none" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
			<polyline points={points.join(" ")} />
		</svg>
	);
}

function Services({ held, services }: { readonly held: Held; readonly services: readonly Service[] }) {
	const { t, locale } = useMessages(messages);
	const manage = held.can.manage;
	return (
		<Section title={t("services")}>
			{services.length === 0 ? <p className={styles.quiet}>{t("noServices")}</p> : null}
			<ul className={styles.list}>
				{services.map(({ name, user, active, since, restarts }) => (
					<li className={styles.row} key={`${user} ${name}`}>
						<span className={styles.grow}>
							{name} <span className={active === "active" ? styles.quiet : styles.bad}>{active}</span>{" "}
							<span className={styles.quiet}>
								{[
									...(since === null ? [] : [t("since", when(since, locale))]),
									...(restarts === 0 ? [] : [t("restarts", restarts)]),
								].join(" · ")}
							</span>
						</span>
						{manage === undefined ? null : (
							<ConfirmPopover
								act={t("restart")}
								onConfirm={async (ctx) => {
									await manage.restart({ name, user }, ctx);
								}}
								text={t("restartText")}
								title={t("restartTitle", name)}
								trigger={
									<Button aria-label={`${t("restart")} ${name}`} density="compact" hierarchy="tertiary">
										{t("restart")}
									</Button>
								}
							/>
						)}
					</li>
				))}
			</ul>
		</Section>
	);
}

type LogProps = { readonly log: NonNullable<Held["can"]["logs"]>["log"] };

function Log({ log }: LogProps) {
	const { t, locale } = useMessages(messages);
	const lines = useWatch(log) as readonly LogLine[] | undefined;
	return (
		<Section title={t("log")}>
			{lines === undefined || lines.length === 0 ? (
				<p className={styles.quiet}>{t("noLog")}</p>
			) : (
				// Newest first in the document's order, so the newest shows without scrolling.
				<ol className={styles.log} data-selectable="">
					{lines.toReversed().map(({ at, unit, text, cursor }) => (
						<li key={cursor}>
							<span className={styles.quiet}>
								{clock(at, locale)} {unit}
							</span>{" "}
							{text}
						</li>
					))}
				</ol>
			)}
		</Section>
	);
}

/** The time of day, with the day before today. */
function when(at: number, locale: string | undefined): string {
	const today = new Date().toDateString() === new Date(at).toDateString();
	return new Date(at).toLocaleString(locale, {
		...(today ? {} : { day: "numeric", month: "short" }),
		hour: "2-digit",
		minute: "2-digit",
	});
}

const clock = (at: number, locale: string | undefined) => new Date(at).toLocaleTimeString(locale);

/** Seconds in their two largest units: "3d 4h", "12m". */
function duration(seconds: number, locale: string | undefined): string {
	const minutes = Math.floor(seconds / 60);
	const parts = [
		["day", Math.floor(minutes / 1440)],
		["hour", Math.floor(minutes / 60) % 24],
		["minute", minutes % 60],
	] as const;
	const first = parts.findIndex(([, count]) => count > 0);
	return parts
		.slice(first === -1 ? 2 : first, first === -1 ? 3 : first + 2)
		.map(([unit, count]) =>
			new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow" }).format(count),
		)
		.join(" ");
}
