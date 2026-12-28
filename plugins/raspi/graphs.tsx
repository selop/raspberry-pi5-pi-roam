// The tiles' little graphs: a line over the last 30 minutes, a strip of when something was so, a bar of how full something
// is. All decoration beside a value in words, so hidden from screen readers; they take the tile's `color`.
import { runs } from "./graph-shapes.ts";
import styles from "./graphs.module.css";

const WIDTH = 120;
const HEIGHT = 28;

type LineProps = {
	readonly values: readonly (number | null)[];
	/** What the bottom and the top stand for. */
	readonly from: number;
	readonly to: number;
	/** A dashed line at this value, when it is between the two. */
	readonly limit?: number;
};

export function Line({ values, from, to, limit }: LineProps) {
	if (values.filter((value) => value !== null).length < 2) return null;
	const step = WIDTH / (values.length - 1);
	const y = (value: number) => {
		const share = Math.min(Math.max((value - from) / (to - from), 0), 1);
		return (HEIGHT - 1 - share * (HEIGHT - 2)).toFixed(1);
	};
	const points = values.flatMap((value, at) =>
		value === null ? [] : [{ x: (at * step).toFixed(1), at: `${(at * step).toFixed(1)},${y(value)}` }],
	);
	const path = points.map((point) => point.at).join(" ");
	return (
		<svg aria-hidden="true" className={styles.line} preserveAspectRatio="none" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
			<polygon points={`${points[0]!.x},${HEIGHT} ${path} ${points.at(-1)!.x},${HEIGHT}`} />
			<polyline points={path} />
			{limit === undefined || limit < from || limit > to ? null : (
				<line x1={0} x2={WIDTH} y1={y(limit)} y2={y(limit)} />
			)}
		</svg>
	);
}

/** When something was so: filled where `values` is true. */
export function Strip({ values }: { readonly values: readonly (boolean | null)[] }) {
	if (values.length < 2) return null;
	return (
		<svg aria-hidden="true" className={styles.strip} preserveAspectRatio="none" viewBox={`0 0 ${values.length} 1`}>
			{runs(values).map(({ start, length }) => (
				<rect height={1} key={start} width={length} x={start} y={0} />
			))}
		</svg>
	);
}

/** How much of the whole is used, from 0 to 1. */
export function Bar({ share }: { readonly share: number }) {
	return (
		<svg aria-hidden="true" className={styles.strip} preserveAspectRatio="none" viewBox="0 0 1 1">
			<rect height={1} width={Math.min(Math.max(share, 0), 1)} x={0} y={0} />
		</svg>
	);
}
