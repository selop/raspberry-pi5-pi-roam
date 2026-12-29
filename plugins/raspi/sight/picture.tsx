// What was found in a frame, drawn on a 16:9 picture: boxes, people as stick figures, outlines, or how far things are.
// Under it the program's preview in a few big pixels, if it prints one; the camera's own picture stays on the Raspberry Pi.
import { type ReactNode, useEffect, useRef } from "react";
import type { Person, Preview, Result, Shape, Thing } from "./schema.ts";
import styles from "./view.module.css";

/** How many colours labels take (`data-tone` in the CSS): a label keeps its own everywhere. */
const TONES = 5;
export function toneOf(label: string): number {
	let sum = 0;
	for (const char of label) sum = (sum * 31 + char.codePointAt(0)!) % 1_000_003;
	return sum % TONES;
}

type PictureProps = {
	readonly result: Result | null;
	readonly preview: Preview | null;
	/** What it shows, in words. */
	readonly label: string;
	/** A thumbnail: no labels. */
	readonly small?: boolean;
	readonly stale?: boolean;
	/** Shown in place of a result. */
	readonly children?: ReactNode;
};

export function Picture({ result, preview, label, small = false, stale = false, children }: PictureProps) {
	return (
		<div aria-label={label} className={styles.frame} data-stale={stale ? "" : undefined} role="img">
			{preview === null ? null : <Pixels {...preview} />}
			{result === null ? children : drawn(result, small)}
		</div>
	);
}

/** The preview, a pixel a pixel: the page makes them big. */
function Pixels({ columns, rows, pixels }: Preview) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const context = canvas.current?.getContext("2d");
		if (!context) return;
		const image = context.createImageData(columns, rows);
		for (let at = 0; at < columns * rows; at++) {
			for (let part = 0; part < 3; part++)
				image.data[at * 4 + part] = Number.parseInt(pixels.charAt(at * 3 + part), 16) * 17;
			image.data[at * 4 + 3] = 255;
		}
		context.putImageData(image, 0, 0);
	}, [columns, rows, pixels]);
	return <canvas className={styles.pixels} height={rows} ref={canvas} width={columns} />;
}

function drawn(result: Result, small: boolean): ReactNode {
	switch (result.kind) {
		case "boxes":
			return <Labelled boxed small={small} things={result.things} />;
		case "poses":
			return (
				<>
					<Canvas>{result.things.map(figure)}</Canvas>
					<Labelled small={small} things={result.things} />
				</>
			);
		case "masks":
			return (
				<>
					<Canvas>{result.things.map(outline)}</Canvas>
					<Labelled small={small} things={result.things} />
				</>
			);
		case "depth":
			return <Depth {...result} />;
	}
}

const percent = (value: number) => `${Math.min(Math.max(value, 0), 1) * 100}%`;

type LabelledProps = { readonly things: readonly Thing[]; readonly small: boolean; readonly boxed?: boolean };

/** Each thing's label at its box, and the box where it is the result. */
function Labelled({ things, small, boxed = false }: LabelledProps) {
	if (small && !boxed) return null;
	return things.map(({ label, score, x, y, w, h }, at) => (
		<div
			className={styles.box}
			data-boxed={boxed ? "" : undefined}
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
	));
}

/** The frame in units: 160 wide, 90 high. */
const WIDE = 160;
const HIGH = 90;

function Canvas({ children }: { readonly children: ReactNode }) {
	return (
		<svg aria-hidden="true" className={styles.canvas} viewBox={`0 0 ${WIDE} ${HIGH}`}>
			{children}
		</svg>
	);
}

/** The body points a stick figure joins, by COCO's order. */
const BONES = [
	...[
		[0, 1],
		[0, 2],
		[1, 3],
		[2, 4],
	],
	...[
		[5, 6],
		[5, 7],
		[7, 9],
		[6, 8],
		[8, 10],
	],
	...[
		[5, 11],
		[6, 12],
		[11, 12],
	],
	...[
		[11, 13],
		[13, 15],
		[12, 14],
		[14, 16],
	],
] as [number, number][];
/** A point less sure than this isn't drawn: it is hidden, or out of the picture. */
const SURE = 0.5;

function figure({ label, points }: Person, at: number) {
	return (
		<g data-tone={toneOf(label)} key={at}>
			{BONES.map(([from, to]) => {
				const [a, b] = [points[from]!, points[to]!];
				if (a.score < SURE || b.score < SURE) return null;
				return <line key={`${from} ${to}`} x1={a.x * WIDE} x2={b.x * WIDE} y1={a.y * HIGH} y2={b.y * HIGH} />;
			})}
			{points.map(({ x, y, score }, point) =>
				score < SURE ? null : (
					// biome-ignore lint/suspicious/noArrayIndexKey: a body point is its place in COCO's order
					<circle cx={x * WIDE} cy={y * HIGH} key={point} r={1} />
				),
			)}
		</g>
	);
}

function outline({ label, outline: points }: Shape, at: number) {
	return (
		<polygon
			data-tone={toneOf(label)}
			key={at}
			points={points.map(({ x, y }) => `${x * WIDE},${y * HIGH}`).join(" ")}
		/>
	);
}

/** Each cell the brighter, the nearer. */
function Depth({ columns, rows, cells }: Extract<Result, { readonly kind: "depth" }>) {
	return (
		<svg
			aria-hidden="true"
			className={styles.depth}
			preserveAspectRatio="none"
			shapeRendering="crispEdges"
			viewBox={`0 0 ${columns} ${rows}`}
		>
			{Array.from({ length: columns * rows }, (_, at) => {
				const far = Number.parseInt(cells.slice(at * 2, at * 2 + 2), 16) / 255;
				return (
					<rect
						height={1}
						// biome-ignore lint/suspicious/noArrayIndexKey: a cell is its place in the map
						key={at}
						opacity={1 - far}
						width={1}
						x={at % columns}
						y={Math.floor(at / columns)}
					/>
				);
			})}
		</svg>
	);
}
