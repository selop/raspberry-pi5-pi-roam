// The hardware on a new session's screen. The composer gives a plugin a place under it (its `below` slot); from there the
// scene is drawn at the top of the start block, in place of Pi's mark, or under the composer should that block be gone.
// The picture is for the eye and the mouse: what one can do is in the labels, which are links and buttons.

import { type AnyKind, bool, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddThing,
	createPortal,
	Popover,
	plugin,
	useLinks,
	useMessages,
	usePageSlot,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import {
	memo,
	type PointerEvent,
	type ReactNode,
	type RefObject,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { SAG } from "../raspi/alarms.ts";
import { type Now, type PiId, PiKind, type Task } from "../raspi/contract.ts";
import { UseCaseSwitch } from "../raspi/sight/switch.tsx";
import { attachedOf, ribbonDisplay } from "./attached.ts";
import { ChipHold, type ChipNow } from "./chip-hold.tsx";
import { closeUp, WHOLE, WITH_DISPLAY } from "./frame.ts";
import { anchors, type Load, type Part, type Shows, scene } from "./hardware.ts";
import { messages } from "./messages.ts";
import { useGlide } from "./motion.ts";
import { type Flat, type Painted, paint, type Vec, view } from "./solids.ts";
import { type Found, type Target, useTargets } from "./targets.ts";
import styles from "./workbench.module.css";

const web = plugin("selop.workbench");
/** Whether the person last left it taken apart, on this device. */
const Apart = web.pageSlot("apart", { initial: true, stored: { version: 1, schema: bool() } });
/** Whether there was a display last time, on this device: the picture has its height from the start. */
const Shown = web.pageSlot("display", { initial: false, stored: { version: 1, schema: bool() } });
/** Whether it came apart before their eyes since the page loaded. */
const Played = web.pageSlot<boolean>("played", { initial: false });

/** Narrower than this (in rem), the labels stand under the picture and the picture is cut close to the hardware. */
const COMPACT_REM = 38;
const CENTER: Vec = [28, 28, 26];
const MIDDLE: Flat = [345, 205];
const ZOOM = 3.15;
/** How far it turns, so that no part leaves the picture or hides behind the others. */
const TURN = [-0.65, 0.95] as const;

/** The scene of a new session's composer; nothing in a session's own. */
export function WorkbenchPart({ where }: ComposerButtonProps) {
	const place = where.workspace;
	return where.session === undefined && place !== undefined ? <Placed place={place} /> : null;
}

function Placed({ place }: { readonly place: WorkspaceId }) {
	const spot = useRef<HTMLSpanElement>(null);
	const [home, setHome] = useState<HTMLElement | null>();
	useLayoutEffect(() => {
		const block = spot.current?.closest("[data-coding-start-composer]");
		if (block == null) {
			setHome(null);
			return;
		}
		const made = document.createElement("div");
		made.dataset.workbench = "";
		block.prepend(made);
		setHome(made);
		return () => made.remove();
	}, []);
	return (
		<>
			<span hidden ref={spot} />
			{home === undefined ? null : home === null ? (
				<Workbench place={place} />
			) : (
				createPortal(<Workbench place={place} />, home)
			)}
		</>
	);
}

function Workbench({ place }: { readonly place: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const targets = useTargets(place);
	const [apart, setApart] = usePageSlot(Apart);
	const [played, setPlayed] = usePageSlot(Played);
	const open = useGlide(apart ? 1 : 0, played ? (apart ? 1 : 0) : 0, 900);
	useLayoutEffect(() => setPlayed(true), [setPlayed]);
	const [yaw, setYaw] = useState(0);
	const [over, setOver] = useState<Part>();
	const [adding, setAdding] = useState<AnyKind>();
	const [chip, setChip] = useState<ChipNow | null>(null);
	const rise = useGlide((chip?.models?.length ?? 0) > 0 ? 1 : 0, 0, 700);
	const load = useMemo<Load>(
		() => ({
			full: chip === null || chip.memory === null ? null : chip.memory.used / chip.memory.total,
			models: chip?.models ?? [],
			rise,
		}),
		[chip, rise],
	);
	const labels = useRef<HTMLDivElement>(null);
	const ruler = useRef<HTMLDivElement>(null);
	const compact = useCompact(ruler);
	const speech = targets?.microphone[0];
	const press = (part: Part) => {
		const way = (of: Part) =>
			labels.current?.querySelector<HTMLElement>(`[data-workbench-part="${of}"] :is(a, button)`);
		if (compact && part === "microphone" && speech?.kind === "open") {
			const { workspace, thing } = speech.found;
			links.open({ kind: "thing", workspace, thing });
			return;
		}
		// Without a label of their own, the others lead where the Raspberry Pi does.
		(way(part) ?? way("pi"))?.click();
	};
	const watched = targets?.pi[0]?.kind === "open" ? targets.pi[0].found : undefined;
	const label = (part: Part, state: ReactNode, name: Part | "plainDisplay" = part): ReactNode => (
		<div
			className={styles.label}
			data-over={over === part ? "" : undefined}
			data-workbench-part={part}
			onPointerEnter={() => setOver(part)}
			onPointerLeave={() => setOver(undefined)}
		>
			<Way
				head={part === "hat" ? <OnChip chip={chip} /> : null}
				onMake={setAdding}
				pi={part === "hat" ? watched : undefined}
				targets={targets?.[part]}
			>
				<span className={styles.title}>{t(compact ? SHORT[part] : name)}</span>
				<span className={styles.state}>{state}</span>
			</Way>
		</div>
	);
	const camera = targets?.camera[0];
	// Any use case's camera reads the same chip.
	const sight = targets?.hat.find((target) => target.kind === "open");
	const now = useNow(place, targets?.pi[0]);
	const attached = attachedOf(now?.snapshot ?? null);
	const [shown, setShown] = usePageSlot(Shown);
	const withDisplay = attached.display === "unknown" ? shown : attached.display === "here";
	useLayoutEffect(() => setShown(withDisplay), [withDisplay, setShown]);
	const screen = ribbonDisplay(now?.snapshot?.displays ?? null);
	const shows: Shows | undefined = withDisplay ? (screen?.on === false ? "off" : "on") : undefined;
	const gone = (["hat", "camera", "cooler", "microphone"] as const).filter((part) => attached[part] === "missing");
	const hatState = (): ReactNode => {
		if (attached.hat === "missing") return t("notConnected");
		if (attached.hat === "silent") return t("silent");
		return chip === null ? t("useCases") : <HatState chip={chip} compact={compact} />;
	};
	const microphoneState = (): ReactNode => {
		if (attached.microphone === "missing") return t("notConnected");
		const live = now?.status === "online" && now.snapshot?.microphones?.some((each) => each.live) === true;
		return (
			<>
				{live ? <span aria-hidden="true" className={styles.led} data-status="online" /> : null}
				{speech?.kind === "make" ? t("setUp", t("speech")) : t("speech")}
			</>
		);
	};
	const screenState = (): string =>
		[...(shows === "off" ? [t("dark")] : []), ...(screen?.size == null ? [] : [screen.size])].join(" · ") || "DSI";
	const cameraState = (): string => {
		if (attached.camera === "missing") return t("notConnected");
		return camera?.kind === "make" && !compact ? t("setUp", t("detection")) : t("detection");
	};
	return (
		<section
			aria-label={t("scene")}
			className={styles.bench}
			data-compact={compact ? "" : undefined}
			data-display={shows}
		>
			<div aria-hidden="true" className={styles.ruler} ref={ruler} />
			{sight === undefined ? null : <ChipHold key={sight.found.thing} onChip={setChip} target={sight} />}
			<Scene
				compact={compact}
				gone={gone.join(" ")}
				load={load}
				onOver={setOver}
				onPress={press}
				onYaw={setYaw}
				open={open}
				over={over}
				shows={shows}
				yaw={yaw}
			/>
			<div className={styles.labels} ref={labels}>
				{compact || shows === undefined
					? null
					: label("display", screenState(), screen?.touch === false ? "plainDisplay" : "display")}
				{label("camera", cameraState())}
				{label("hat", hatState())}
				{compact ? null : label("cooler", <CoolerState gone={attached.cooler === "missing"} now={now} />)}
				{compact ? null : label("microphone", microphoneState())}
				{label("pi", <PiState target={targets?.pi[0]} />)}
				{compact ? null : label("supply", <SupplyState now={now} />)}
			</div>
			<button
				aria-label={compact ? t(apart ? "together" : "apart") : undefined}
				className={styles.toggle}
				data-apart={apart ? "" : undefined}
				onClick={() => setApart(!apart)}
				type="button"
			>
				<Stack open={open} />
				{compact ? null : t(apart ? "together" : "apart")}
			</button>
			{adding === undefined ? null : (
				<AddThing
					start={{ kind: adding.name }}
					onAdded={() => setAdding(undefined)}
					onClose={() => setAdding(undefined)}
					opens
					workspace={place}
				/>
			)}
		</section>
	);
}

/** The hardware as three small plates (the board, the cooler, the HAT), as far apart as the picture is `open`. */
function Stack({ open }: { readonly open: number }) {
	const gap = 2.6 + 3 * open;
	return (
		<svg aria-hidden="true" className={styles.stack} viewBox="0 0 24 24">
			{[1, 0, -1].map((level) => (
				<g key={level} transform={`translate(0 ${(level * gap).toFixed(2)})`}>
					<path d="M12 7.2L21 12L12 16.8L3 12Z" />
				</g>
			))}
		</svg>
	);
}

/** The parts' names where there is little room. */
const SHORT = {
	camera: "cameraShort",
	hat: "hat",
	pi: "piShort",
	cooler: "cooler",
	supply: "supply",
	microphone: "microphone",
	display: "display",
} as const;

/** Whether `element`, as wide as the picture may get, is too narrow for labels beside it; known before the first paint. */
function useCompact(element: RefObject<HTMLElement | null>): boolean {
	const [compact, setCompact] = useState(false);
	useLayoutEffect(() => {
		const box = element.current;
		if (box === null) return;
		const measure = () => {
			const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
			setCompact(box.clientWidth < COMPACT_REM * rem);
		};
		measure();
		const watch = new ResizeObserver(measure);
		watch.observe(box);
		return () => watch.disconnect();
	}, [element]);
	return compact;
}

/** A part's label as the way to its plugin: a link to the one there is, the make of a missing one, a list of several. */
function Way({
	head,
	pi,
	targets,
	onMake,
	children,
}: {
	/** What stands over the choices. */
	readonly head: ReactNode;
	/** The Raspberry Pi whose use cases can be turned on and off here. */
	readonly pi: Found | undefined;
	readonly targets: readonly Target[] | undefined;
	readonly onMake: (kind: AnyKind) => void;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const href = ({ workspace, thing }: Found): string => links.href({ kind: "thing", workspace, thing });
	const [first, ...more] = targets ?? [];
	if (first === undefined || (more.length === 0 && first.kind === "none"))
		return (
			<button className={styles.way} disabled title={first === undefined ? undefined : t("notHere")} type="button">
				{children}
			</button>
		);
	if (more.length === 0)
		return first.kind === "open" ? (
			<a className={styles.way} href={href(first.found)}>
				{children}
			</a>
		) : (
			<button
				className={styles.way}
				onClick={() => (first.kind === "make" ? onMake(first.make) : undefined)}
				type="button"
			>
				{children}
			</button>
		);
	return (
		<Popover.Root>
			<Popover.Trigger className={styles.way}>{children}</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start">
					<Popover.Popup className={styles.choices}>
						{head}
						<ul className={styles.list}>
							{[first, ...more].map((target) => {
								const several = [first, ...more].filter((each) => each.of === target.of).length > 1;
								const name =
									target.kind === "open" && several ? `${t(target.of)}: ${target.found.name}` : t(target.of);
								const task = TASK_OF[target.of];
								return (
									<li
										data-workbench-choice={target.of}
										key={target.kind === "open" ? target.found.thing : target.of}
									>
										{target.kind === "open" ? (
											<a href={href(target.found)}>{name}</a>
										) : target.kind === "make" ? (
											<button onClick={() => onMake(target.make)} type="button">
												{t("setUp", name)}
											</button>
										) : (
											<span>{name}</span>
										)}
										{pi === undefined || task === undefined ? null : (
											<UseCaseSwitch pi={pi.thing as PiId} task={task} workspace={pi.workspace} />
										)}
									</li>
								);
							})}
						</ul>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The camera program's use case behind each choice, which its button turns on and off. */
const TASK_OF: Readonly<Partial<Record<Target["of"], Task>>> = {
	detection: "detection",
	pose: "pose",
	segmentation: "segmentation",
	depth: "depth",
};

const gigabytes = (bytes: number, locale: string | undefined): string =>
	(bytes / 1e9).toLocaleString(locale, { maximumFractionDigits: 1 });

/** What is on the chip: its language models by name (any model, without one), how many more, and how full its memory is. */
function HatState({ chip: { models, memory }, compact }: { readonly chip: ChipNow; readonly compact: boolean }) {
	const { t, locale } = useMessages(messages);
	const known = models ?? [];
	const languages = known.filter(({ language }) => language);
	const named = languages.length > 0 ? languages : known.slice(0, 1);
	const more = known.length - named.length;
	const facts = [
		// Its menu lists them, where there is no room for their number.
		...(more > 0 && !compact ? [t("more", more)] : []),
		...(memory === null ? [] : [t("memory", gigabytes(memory.used, locale), gigabytes(memory.total, locale))]),
	];
	return (
		<span className={styles.load} data-workbench-load="">
			<span className={styles.model} data-language={languages.length > 0 ? "" : undefined}>
				{models === null
					? "Hailo-10H"
					: named.length === 0
						? t("noModel")
						: named.map(({ name }) => name).join(", ")}
			</span>
			{facts.length === 0 ? null : <span>{facts.join(" · ")}</span>}
			{memory === null ? null : (
				<span aria-hidden="true" className={styles.meter}>
					<span style={{ inlineSize: `${(memory.used / memory.total) * 100}%` }} />
				</span>
			)}
		</span>
	);
}

/** Every model on the chip, over the choices. */
function OnChip({ chip }: { readonly chip: ChipNow | null }) {
	const { t } = useMessages(messages);
	const models = chip?.models ?? [];
	if (models.length === 0) return null;
	return (
		<div className={styles.onChip}>
			<p>{t("onChip")}</p>
			<ul className={styles.models} data-workbench-models="">
				{models.map(({ name, language }) => (
					<li data-language={language ? "" : undefined} key={name}>
						{name}
					</li>
				))}
			</ul>
		</div>
	);
}

const NOW = ["now"] as const;

/** The Raspberry Pi of `target` and its newest sample, the last one while it is away; `null` while none is known. */
function useNow(place: WorkspaceId, target: Target | undefined): Now | null {
	const found = target?.kind === "open" ? target.found : undefined;
	const hold = useThing(PiKind, found?.workspace ?? place, found?.thing as PiId | undefined, NOW);
	return hold.kind === "ready" ? hold.held.data.now : null;
}

/** How fast the fan turns; what the part is while nobody can tell. */
function CoolerState({ now, gone }: { readonly now: Now | null; readonly gone: boolean }) {
	const { t, locale } = useMessages(messages);
	if (gone) return t("noFan");
	const fan = now?.status === "online" ? now.snapshot?.fan : undefined;
	if (fan === undefined || fan === null) return t("cooling");
	return fan === 0 ? t("idle") : t("rpm", fan.toLocaleString(locale));
}

/** What the supply gives: its voltage, said in amber when it sags, and the current it offers. */
function SupplyState({ now }: { readonly now: Now | null }) {
	const { t, locale } = useMessages(messages);
	const snapshot = now?.status === "online" ? now.snapshot : null;
	const { voltage = null, supply = null, throttled = null } = snapshot ?? {};
	const low = (voltage !== null && voltage < SAG) || throttled?.now.includes("under-voltage") === true;
	const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
	const facts = [
		...(low ? [t("lowPower")] : []),
		...(voltage === null ? [] : [t("volts", voltage.toLocaleString(locale, digits))]),
		...(supply === null ? [] : [t("amps", supply.toLocaleString(locale))]),
	];
	return <span className={low ? styles.low : undefined}>{facts.length === 0 ? t("usbC") : facts.join(" · ")}</span>;
}

/** How the Raspberry Pi is doing right now, or what pressing it does while none is watched. */
function PiState({ target }: { readonly target: Target | undefined }) {
	const { t } = useMessages(messages);
	if (target?.kind === "open") return <PiNow found={target.found} />;
	return target?.kind === "make" ? t("setUp", t("monitor")) : t("monitor");
}

function PiNow({ found }: { readonly found: Found }) {
	const { t, locale } = useMessages(messages);
	const hold = useThing(PiKind, found.workspace, found.thing as PiId, NOW);
	if (hold.kind !== "ready") return t("monitor");
	const { status, snapshot } = hold.held.data.now;
	const number = (value: number): string => value.toLocaleString(locale, { maximumFractionDigits: 1 });
	const facts =
		status === "online" && snapshot !== null
			? [
					...(snapshot.temperature === null ? [] : [t("degrees", number(snapshot.temperature))]),
					...(snapshot.cpu === null ? [] : [t("cpu", number(snapshot.cpu))]),
				]
			: [];
	return (
		<>
			<span aria-hidden="true" className={styles.led} data-status={status} />
			{facts.length > 0 ? (
				<span className={styles.facts}>
					{facts.map((fact) => (
						<span key={fact}>{fact}</span>
					))}
				</span>
			) : (
				t(status)
			)}
		</>
	);
}

type SceneProps = {
	readonly compact: boolean;
	/** The parts that aren't connected, with spaces between them. */
	readonly gone: string;
	readonly load: Load;
	readonly open: number;
	/** What the display shows; none is drawn without. */
	readonly shows: Shows | undefined;
	readonly yaw: number;
	readonly over: Part | undefined;
	readonly onYaw: (yaw: number) => void;
	readonly onOver: (part: Part | undefined) => void;
	readonly onPress: (part: Part) => void;
};

/**
 * A press on the picture: where it began, and what it turned into. The picture takes a finger's every move
 * (`touch-action: none`: else a phone's drawer opens under a turn to the right), so it also scrolls the page for it.
 */
type Drag = {
	readonly x: number;
	readonly y: number;
	readonly yaw: number;
	readonly scroller: Element | undefined;
	readonly top: number;
	does: "nothing" | "turn" | "scroll";
};

/** What scrolls up and down around `element`. */
function scrollerOf(element: Element): Element | undefined {
	for (let at = element.parentElement; at !== null; at = at.parentElement)
		if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
	return undefined;
}

/** The picture: drag it sideways to turn it, press a part to go where its label goes. */
function Scene({ compact, gone, load, open, shows, yaw, over, onYaw, onOver, onPress }: SceneProps) {
	const seen = useMemo(() => view(yaw, CENTER, ZOOM, MIDDLE), [yaw]);
	const solids = useMemo(() => scene(open, load, shows), [open, load, shows]);
	const painted = useMemo(() => paint(solids, seen), [solids, seen]);
	const { x, y, width, height } = useMemo(
		() => (compact ? closeUp(open, seen, shows) : shows === undefined ? WHOLE : WITH_DISPLAY),
		[compact, open, seen, shows],
	);
	const drag = useRef<Drag>(undefined);
	const partAt = (target: EventTarget): Part | undefined => {
		const piece = target instanceof Element ? target.closest("[data-piece]")?.getAttribute("data-piece") : undefined;
		return PARTS.find((part) => part === piece);
	};
	const move = (event: PointerEvent<SVGSVGElement>) => {
		const from = drag.current;
		if (from === undefined) {
			if (event.pointerType === "mouse") onOver(partAt(event.target));
			return;
		}
		const [across, down] = [event.clientX - from.x, event.clientY - from.y];
		if (from.does === "nothing") {
			if (Math.hypot(across, down) < 5) return;
			event.currentTarget.setPointerCapture(event.pointerId);
			from.does = event.pointerType === "touch" && Math.abs(down) > Math.abs(across) ? "scroll" : "turn";
		}
		if (from.does === "scroll") from.scroller?.scrollTo({ top: from.top - down });
		else onYaw(Math.min(TURN[1], Math.max(TURN[0], from.yaw + across / 260)));
	};
	const points = anchors(open);
	return (
		<svg
			aria-hidden="true"
			className={styles.scene}
			data-gone={gone === "" ? undefined : gone}
			data-over={over}
			onPointerCancel={() => {
				drag.current = undefined;
			}}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				const scroller = scrollerOf(event.currentTarget);
				const { clientX, clientY } = event;
				drag.current = { x: clientX, y: clientY, yaw, scroller, top: scroller?.scrollTop ?? 0, does: "nothing" };
			}}
			onPointerLeave={() => onOver(undefined)}
			onPointerMove={move}
			onPointerUp={(event) => {
				const from = drag.current;
				drag.current = undefined;
				const part = partAt(event.target);
				if (from?.does === "nothing" && part !== undefined) onPress(part);
			}}
			viewBox={[x, y, width, height].map((each) => each.toFixed(1)).join(" ")}
		>
			<Floor compact={compact} project={seen.project} />
			{painted.map((piece) => (
				<Piece key={piece.id} painted={piece} />
			))}
			{PARTS.filter((part) => part !== "display" || shows !== undefined).map((part) => (
				<path
					className={styles.lead}
					d={lead(seen.project(points[part]), LEADS[part])}
					data-lead={part}
					key={part}
				/>
			))}
		</svg>
	);
}

const Piece = memo(function Piece({ painted: { part, shapes } }: { readonly painted: Painted }) {
	return (
		<g data-piece={part}>
			{shapes.map((shape, at) =>
				shape.kind === "path" ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: a solid's faces hold no state
					<path d={shape.d} fill={shape.fill} key={at} stroke={shape.stroke} strokeWidth={shape.width} />
				) : (
					// biome-ignore lint/suspicious/noArrayIndexKey: a solid's words hold no state
					<text fill={shape.fill} fontSize={shape.size} key={at} transform={shape.matrix}>
						{shape.text}
					</text>
				),
			)}
		</g>
	);
});

const PARTS: readonly Part[] = ["camera", "hat", "cooler", "microphone", "pi", "supply", "display"];

/** Where the labels stand (`workbench.module.css`): their line's end, and which way it comes: from a part at the left (`bend` under 0), the right, or above. */
const LEADS: Readonly<Record<Part, { readonly to: Flat; readonly bend: number }>> = {
	camera: { to: [96, 150], bend: 0 },
	cooler: { to: [598, 186], bend: -22 },
	supply: { to: [60, 336], bend: 0 },
	display: { to: [100, -19], bend: 22 },
	hat: { to: [574, 96], bend: -34 },
	microphone: { to: [598, 276], bend: -22 },
	pi: { to: [598, 340], bend: -22 },
};

/** A line from a part to its label, bent as a trace is, with a via at the part. */
function lead([x, y]: Flat, { to, bend }: { readonly to: Flat; readonly bend: number }): string {
	const via = `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
	// Beside its label: straight under it, which hides the end.
	if (bend === 0 && y > to[1]) return `${via}M${x - 3} ${y}H${to[0]}`;
	if (bend === 0) {
		const down = Math.max(y + 8, to[1] - 24);
		return `${via}M${x} ${y + 3}V${down}Q${x} ${to[1] - 12} ${(x + to[0]) / 2} ${to[1] - 8}Q${to[0]} ${to[1] - 4} ${to[0]} ${to[1]}`;
	}
	const on = bend < 0 ? 1 : -1;
	return `${via}M${x + 3 * on} ${y}H${to[0] + bend - 10 * on}Q${to[0] + bend} ${y} ${to[0] + bend + 6 * on} ${y + (to[1] - y) * 0.25}L${to[0] - 8 * on} ${to[1] - (to[1] - y) * 0.15}Q${to[0] - 4 * on} ${to[1]} ${to[0]} ${to[1]}`;
}

/** The floor it stands over, fading out: a grid every 20 mm, two lines of it the axes. */
function Floor({ compact, project }: { readonly compact: boolean; readonly project: (point: Vec) => Flat }) {
	const id = useId();
	const line = (from: Vec, to: Vec): string => `M${project(from).join(" ")}L${project(to).join(" ")}`;
	const steps = Array.from({ length: 19 }, (_, at) => -152 + at * 20);
	const [cx, cy] = project([28, 28, -14]);
	// An SVG mask: Safari knows no CSS one on a part of a picture.
	const [rx, ry] = compact ? [250, 165] : [300, 175];
	return (
		<g className={styles.floor}>
			<radialGradient id={`${id}fade`}>
				<stop offset="0.5" stopColor="#fff" />
				<stop offset="1" stopColor="#fff" stopOpacity="0" />
			</radialGradient>
			<mask height="1200" id={`${id}mask`} maskUnits="userSpaceOnUse" width="1600" x="-400" y="-400">
				<ellipse cx={cx} cy={compact ? cy - 50 : cy - 20} fill={`url(#${id}fade)`} rx={rx} ry={ry} />
			</mask>
			<g mask={`url(#${id}mask)`}>
				<path
					d={steps
						.map((at) => line([at, -152, -14], [at, 208, -14]) + line([-152, at, -14], [208, at, -14]))
						.join("")}
				/>
				<path
					className={styles.axis}
					d={line([28, -152, -14], [28, 208, -14]) + line([-152, 28, -14], [208, 28, -14])}
				/>
			</g>
		</g>
	);
}
