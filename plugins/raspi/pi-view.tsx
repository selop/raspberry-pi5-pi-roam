// A Pi now: its connection, the numbers with their last 30 minutes, its busiest processes, its services with Restart,
// its alarms, and the services' log. While it is away the last sample stays, faded.
import { Button } from "@earendil-works/elanor-react";
import { formatBytes } from "@earendil-works/pi-roam/v1";
import {
	BoltIcon,
	ConfirmPopover,
	MemoryIcon,
	type ThingViewProps,
	useMessages,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { SAG } from "./alarms.ts";
import type { LogLine, PiKind, Point, Service, Snapshot } from "./contract.ts";
import { around } from "./graph-shapes.ts";
import { Bar, Line, Strip } from "./graphs.tsx";
import { CameraIcon, ChipIcon, DiskIcon, FanIcon, NetworkIcon, RamIcon, SpeedIcon, ThermostatIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import styles from "./pi-view.module.css";
import { UseCases } from "./use-cases.tsx";

export const PI_READ = ["settings", "now", "history", "alarms"] as const;

type Held = ThingViewProps<typeof PiKind, typeof PI_READ>["held"];

export function PiScreen({ held, thing, workspace }: ThingViewProps<typeof PiKind, typeof PI_READ>) {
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
					{snapshot.program !== null ? (
						<Section title={t("useCases")}>
							<UseCases pi={thing} workspace={workspace} />
						</Section>
					) : snapshot.hailo ? (
						<Section title={t("useCases")}>
							<p className={styles.quiet}>{t("noProgram")}</p>
						</Section>
					) : null}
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

/** The 5 V tile's ends: what the USB specification allows, and a little under the alarm. */
const VOLTS = { from: 4.7, to: 5.3 };
/** The fan tile's top, about what the official Active Cooler does flat out; a faster fan sets its own. */
const RPM = 8000;
/** The least °C between the temperature tile's ends. */
const DEGREES = 10;
/** The least bytes a second at the network tile's top, so that a quiet line stays low. */
const BUSY = 100_000;
/** A Wi-Fi's signal in dBm from which it is strong, and from which it will do. */
const STRONG = -60;
const FAIR = -75;

function Numbers({ snapshot, history, hot = Number.POSITIVE_INFINITY }: NumbersProps) {
	const { t } = useMessages(messages);
	const { cpu, load, memory, temperature, throttled, voltage, fan, disk, cameras, cameraUsers, chip, network } =
		snapshot;
	const slowed = throttled !== null && throttled.now.length > 0;
	const temperatures = history.map((point) => point.temperature);
	const fans = history.map((point) => point.fan);
	const chipTemperatures = history.map((point) => point.chipTemperature);
	const traffic = history.map((point) => point.network);
	return (
		<dl className={styles.numbers}>
			<Figure
				graph={<Line from={0} to={100} values={history.map((point) => point.cpu)} />}
				icon={<MemoryIcon size={ICON} />}
				label={t("cpu")}
				note={t("load", load.toFixed(2))}
				value={cpu === null ? "…" : `${cpu} %`}
			/>
			<Figure
				graph={<Line from={0} to={100} values={history.map((point) => point.memory)} />}
				icon={<RamIcon size={ICON} />}
				label={t("memory")}
				value={t("of", formatBytes(memory.used), formatBytes(memory.total))}
			/>
			{temperature === null ? null : (
				<Figure
					bad={temperature >= hot}
					graph={<Line {...around(temperatures, DEGREES)} limit={hot} values={temperatures} />}
					icon={<ThermostatIcon size={ICON} />}
					label={t("temperature")}
					value={`${temperature} °C`}
				/>
			)}
			{throttled === null ? null : (
				<Figure
					bad={slowed}
					graph={
						<span className={styles.bad}>
							<Strip values={history.map((point) => point.throttled)} />
						</span>
					}
					icon={<SpeedIcon size={ICON} />}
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
			{voltage === null ? null : (
				<Figure
					bad={voltage < SAG}
					graph={<Line {...VOLTS} limit={SAG} values={history.map((point) => point.voltage)} />}
					icon={<BoltIcon size={ICON} />}
					label={t("power")}
					value={`${voltage.toFixed(2)} V`}
				/>
			)}
			{fan === null ? null : (
				<Figure
					graph={<Line from={0} to={Math.max(RPM, ...fans.map((rpm) => rpm ?? 0))} values={fans} />}
					icon={<FanIcon size={ICON} />}
					label={t("fan")}
					value={`${fan} rpm`}
				/>
			)}
			{chip === null ? null : (
				<>
					<Figure
						graph={<Line from={0} to={100} values={history.map((point) => point.chipLoad)} />}
						icon={<ChipIcon size={ICON} />}
						label={t("chipLoad")}
						value={`${Math.round(chip.load)} %`}
					/>
					<Figure
						graph={<Line from={0} to={100} values={history.map((point) => point.chipMemory)} />}
						icon={<RamIcon size={ICON} />}
						label={t("chipMemory")}
						value={t("of", formatBytes(chip.memory.used), formatBytes(chip.memory.total))}
					/>
					<Figure
						graph={<Line {...around(chipTemperatures, DEGREES)} values={chipTemperatures} />}
						icon={<ThermostatIcon size={ICON} />}
						label={t("chipTemperature")}
						value={`${chip.temperature} °C`}
					/>
				</>
			)}
			{cameras === null ? null : (
				<Figure
					graph={cameras.length === 0 ? null : <Strip values={history.map((point) => point.camera)} />}
					icon={<CameraIcon size={ICON} />}
					label={t("camera")}
					note={
						cameras.length === 0
							? undefined
							: cameraUsers.length === 0
								? t("cameraFree")
								: t("cameraUsed", cameraUsers.join(", "))
					}
					value={cameras.map(({ name }) => name).join(", ") || t("noCamera")}
					title={cameras.map(({ name, size }) => (size === null ? name : `${name} · ${size}`)).join(", ")}
				/>
			)}
			{network === null ? null : (
				<Figure
					graph={<Line from={0} to={Math.max(BUSY, ...traffic.map((bytes) => bytes ?? 0))} values={traffic} />}
					icon={<NetworkIcon size={ICON} />}
					label={t("network")}
					note={
						network.signal === null
							? network.name
							: t(network.signal >= STRONG ? "wifiStrong" : network.signal >= FAIR ? "wifiFair" : "wifiWeak")
					}
					title={
						network.down === null
							? network.name
							: t("traffic", `${formatBytes(network.down)}/s`, `${formatBytes(network.up ?? 0)}/s`)
					}
					value={network.down === null ? "…" : `${formatBytes(network.down + (network.up ?? 0))}/s`}
				/>
			)}
			<Figure
				graph={<Bar share={disk.size === 0 ? 0 : disk.used / disk.size} />}
				icon={<DiskIcon size={ICON} />}
				label={t("disk")}
				value={t("of", formatBytes(disk.used), formatBytes(disk.size))}
			/>
		</dl>
	);
}

const ICON = 18;

type FigureProps = {
	readonly icon: ReactNode;
	readonly label: string;
	readonly value: string;
	readonly note?: string;
	readonly bad?: boolean;
	/** The rest of it, for whoever points at the value. */
	readonly title?: string;
	readonly graph: ReactNode;
};

function Figure({ icon, label, value, note, bad = false, title, graph }: FigureProps) {
	return (
		<div className={styles.number} data-bad={bad ? "" : undefined}>
			<dt className={styles.label}>
				{icon}
				{label}
			</dt>
			<dd className={bad ? styles.bad : undefined} title={title}>
				{value} {note === undefined ? null : <span className={styles.quiet}>{note}</span>}
			</dd>
			<dd className={styles.graph}>{graph}</dd>
		</div>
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
