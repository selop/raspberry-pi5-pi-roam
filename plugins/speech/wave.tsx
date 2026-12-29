// Loudness as bars around a middle line, over a span of time. Decoration beside words, so hidden from screen readers;
// it takes the `color` it stands in.

import styles from "./pipeline-view.module.css";
import { BIN_MS, type Loudness } from "./schema.ts";

type Props = {
	readonly loudness: Loudness | null;
	/** The span the whole width stands for, on the Raspberry Pi's clock. */
	readonly from: number;
	readonly to: number;
};

const HEIGHT = 100;

export function Wave({ loudness, from, to }: Props) {
	const span = Math.max(to - from, BIN_MS);
	return (
		<svg aria-hidden="true" className={styles.wave} preserveAspectRatio="none" viewBox={`0 0 ${span} ${HEIGHT}`}>
			{loudness?.values.map((value, n) => {
				const x = loudness.from + n * BIN_MS - from;
				if (x <= -BIN_MS || x >= span) return null;
				const height = Math.max(value, 3);
				return <rect height={height} key={x + from} width={BIN_MS * 0.6} x={x} y={(HEIGHT - height) / 2} />;
			})}
		</svg>
	);
}
