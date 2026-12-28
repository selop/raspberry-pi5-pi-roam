// The hardware on a new session's screen. The composer gives a plugin a place under it (its `below` slot); from there the
// scene is drawn at the top of the start block, in place of Pi's mark, or under the composer should that block be gone.
// The picture is for the eye and the mouse: what one can do is in the labels, which are links and buttons.

import { Button, Menu } from "@earendil-works/elanor-react";
import { type AnyKind, bool, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddThing,
	createPortal,
	plugin,
	useLinks,
	useMessages,
	usePageSlot,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { memo, type PointerEvent, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type PiId, PiKind } from "../raspi/contract.ts";
import { anchors, type Part, scene } from "./hardware.ts";
import { messages } from "./messages.ts";
import { useGlide } from "./motion.ts";
import { type Flat, type Painted, paint, type Vec, view } from "./solids.ts";
import { type Found, type Target, useTargets } from "./targets.ts";
import styles from "./workbench.module.css";

const web = plugin("selop.workbench");
/** Whether the person last left it taken apart, on this device. */
const Apart = web.pageSlot("apart", { initial: true, stored: { version: 1, schema: bool() } });
/** Whether it came apart before their eyes since the page loaded. */
const Played = web.pageSlot<boolean>("played", { initial: false });

const [WIDTH, HEIGHT] = [760, 400] as const;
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
	const targets = useTargets(place);
	const [apart, setApart] = usePageSlot(Apart);
	const [played, setPlayed] = usePageSlot(Played);
	const open = useGlide(apart ? 1 : 0, played ? (apart ? 1 : 0) : 0, 900);
	useLayoutEffect(() => setPlayed(true), [setPlayed]);
	const [yaw, setYaw] = useState(0);
	const [over, setOver] = useState<Part>();
	const [adding, setAdding] = useState<AnyKind>();
	const labels = useRef<HTMLDivElement>(null);
	const press = (part: Part) =>
		labels.current?.querySelector<HTMLElement>(`[data-workbench-part="${part}"] :is(a, button)`)?.click();
	const label = (part: Part, state: ReactNode): ReactNode => (
		<div
			className={styles.label}
			data-over={over === part ? "" : undefined}
			data-workbench-part={part}
			onPointerEnter={() => setOver(part)}
			onPointerLeave={() => setOver(undefined)}
		>
			<Way onMake={setAdding} targets={targets?.[part]}>
				<span className={styles.title}>{t(part)}</span>
				<span className={styles.state}>{state}</span>
			</Way>
		</div>
	);
	const camera = targets?.camera[0];
	return (
		<section aria-label={t("scene")} className={styles.bench}>
			<Scene onOver={setOver} onPress={press} onYaw={setYaw} open={open} over={over} yaw={yaw} />
			<div className={styles.labels} ref={labels}>
				{label("camera", camera?.kind === "make" ? t("setUp", t("detection")) : t("detection"))}
				{label("hat", t("useCases"))}
				{label("pi", <PiState target={targets?.pi[0]} />)}
			</div>
			<div className={styles.toggle}>
				<Button density="compact" hierarchy="tertiary" onClick={() => setApart(!apart)}>
					{t(apart ? "together" : "apart")}
				</Button>
			</div>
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

/** A part's label as the way to its plugin: a link to the one there is, the make of a missing one, a menu of several. */
function Way({
	targets,
	onMake,
	children,
}: {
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
		<Menu.Root>
			<Menu.Trigger className={styles.way}>{children}</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start">
					<Menu.Popup>
						{[first, ...more].map((target) => {
							if (target.kind === "open") {
								const several = [first, ...more].filter((each) => each.of === target.of).length > 1;
								return (
									<Menu.LinkItem href={href(target.found)} key={target.found.thing}>
										{several ? `${t(target.of)}: ${target.found.name}` : t(target.of)}
									</Menu.LinkItem>
								);
							}
							return (
								<Menu.Item
									disabled={target.kind === "none"}
									key={target.of}
									onClick={() => (target.kind === "make" ? onMake(target.make) : undefined)}
								>
									{target.kind === "make" ? t("setUp", t(target.of)) : t(target.of)}
								</Menu.Item>
							);
						})}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

const NOW = ["now"] as const;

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
			{facts.length > 0 ? facts.join(" · ") : t(status)}
		</>
	);
}

type SceneProps = {
	readonly open: number;
	readonly yaw: number;
	readonly over: Part | undefined;
	readonly onYaw: (yaw: number) => void;
	readonly onOver: (part: Part | undefined) => void;
	readonly onPress: (part: Part) => void;
};

/** The picture: drag it sideways to turn it, press a part to go where its label goes. */
function Scene({ open, yaw, over, onYaw, onOver, onPress }: SceneProps) {
	const seen = useMemo(() => view(yaw, CENTER, ZOOM, MIDDLE), [yaw]);
	const solids = useMemo(() => scene(open), [open]);
	const painted = useMemo(() => paint(solids, seen), [solids, seen]);
	const drag = useRef<{ readonly x: number; readonly yaw: number; moved: boolean }>(undefined);
	const partAt = (target: EventTarget): Part | undefined => {
		const piece = target instanceof Element ? target.closest("[data-piece]")?.getAttribute("data-piece") : undefined;
		return piece === "pi" || piece === "hat" || piece === "camera" ? piece : undefined;
	};
	const move = (event: PointerEvent<SVGSVGElement>) => {
		const from = drag.current;
		if (from === undefined) {
			if (event.pointerType === "mouse") onOver(partAt(event.target));
			return;
		}
		const by = event.clientX - from.x;
		if (!from.moved && Math.abs(by) < 5) return;
		if (!from.moved) event.currentTarget.setPointerCapture(event.pointerId);
		from.moved = true;
		onYaw(Math.min(TURN[1], Math.max(TURN[0], from.yaw + by / 260)));
	};
	const points = anchors(open);
	return (
		<svg
			aria-hidden="true"
			className={styles.scene}
			data-over={over}
			onPointerCancel={() => {
				drag.current = undefined;
			}}
			onPointerDown={(event) => {
				if (event.button === 0) drag.current = { x: event.clientX, yaw, moved: false };
			}}
			onPointerLeave={() => onOver(undefined)}
			onPointerMove={move}
			onPointerUp={(event) => {
				const from = drag.current;
				drag.current = undefined;
				const part = partAt(event.target);
				if (from !== undefined && !from.moved && part !== undefined) onPress(part);
			}}
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
		>
			<Floor project={seen.project} />
			{painted.map((piece) => (
				<Piece key={piece.id} painted={piece} />
			))}
			{(["camera", "hat", "pi"] as const).map((part) => (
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

/** Where the labels stand (`workbench.module.css`): their line's end, and whether it leaves them to the right. */
const LEADS: Readonly<Record<Part, { readonly to: Flat; readonly bend: number }>> = {
	camera: { to: [96, 236], bend: 0 },
	hat: { to: [574, 96], bend: -34 },
	pi: { to: [598, 276], bend: -22 },
};

/** A line from a part to its label, bent as a trace is, with a via at the part. */
function lead([x, y]: Flat, { to, bend }: { readonly to: Flat; readonly bend: number }): string {
	const via = `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
	if (bend === 0) {
		const down = Math.max(y + 8, to[1] - 24);
		return `${via}M${x} ${y + 3}V${down}Q${x} ${to[1] - 12} ${(x + to[0]) / 2} ${to[1] - 8}Q${to[0]} ${to[1] - 4} ${to[0]} ${to[1]}`;
	}
	return `${via}M${x + 3} ${y}H${to[0] + bend - 10}Q${to[0] + bend} ${y} ${to[0] + bend + 6} ${y + (to[1] - y) * 0.25}L${to[0] - 8} ${to[1] - (to[1] - y) * 0.15}Q${to[0] - 4} ${to[1]} ${to[0]} ${to[1]}`;
}

/** The floor it stands over: a grid every 20 mm, two lines of it the axes. */
function Floor({ project }: { readonly project: (point: Vec) => Flat }) {
	const line = (from: Vec, to: Vec): string => `M${project(from).join(" ")}L${project(to).join(" ")}`;
	const steps = Array.from({ length: 19 }, (_, at) => -152 + at * 20);
	return (
		<g className={styles.floor}>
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
	);
}
