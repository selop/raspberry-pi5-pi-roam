// Loudness as a flowing shape around a middle line, over a span of time that moves. Decoration beside words, so hidden from screen
// readers; it takes the `color` it stands in.
import { memo, useRef, useState } from "react";
import { Glide } from "./clock.ts";
import { useDraw } from "./frames.tsx";
import styles from "./pipeline-view.module.css";
import { BIN_MS, type Loudness } from "./schema.ts";
import { outline } from "./wave-shape.ts";

/** What the whole width stands for, on the Raspberry Pi's clock; `key` says which way of showing it this is. */
export type Shown = { readonly from: number; readonly to: number; readonly key: string };

type Props = { readonly loudness: Loudness | null; readonly shown: (at: number) => Shown };

const HEIGHT = 100;

export function Wave({ loudness, shown }: Props) {
	const svg = useRef<SVGSVGElement>(null);
	const [left] = useState(() => new Glide());
	const [right] = useState(() => new Glide());
	const zero = loudness?.from ?? 0;
	useDraw((at, passed) => {
		const { from, to, key } = shown(at);
		const [a, b] = [left.to(from, key, passed), right.to(to, key, passed)];
		// The shape stays where it is, only the window over them moves.
		svg.current?.setAttribute(
			"viewBox",
			`${(a - zero).toFixed(1)} 0 ${Math.max(b - a, BIN_MS).toFixed(1)} ${HEIGHT}`,
		);
	});
	return (
		<svg aria-hidden="true" className={styles.wave} preserveAspectRatio="none" ref={svg}>
			{loudness === null ? null : <Shape values={loudness.values} />}
		</svg>
	);
}

/** All of it, for a place as wide as it lasted. */
export function WholeWave({ loudness }: { readonly loudness: Loudness }) {
	return (
		<svg
			aria-hidden="true"
			className={styles.wave}
			preserveAspectRatio="none"
			viewBox={`0 0 ${loudness.values.length * BIN_MS} ${HEIGHT}`}
		>
			<Shape values={loudness.values} />
		</svg>
	);
}

/** The sound's outline, and the same flatter and stronger inside it. */
const Shape = memo(function Shape({ values }: Pick<Loudness, "values">) {
	const d = outline(values, BIN_MS, HEIGHT);
	return (
		<>
			<path d={d} opacity={0.45} />
			<path d={d} transform={`translate(0 ${HEIGHT * 0.225}) scale(1 0.55)`} />
		</>
	);
});
