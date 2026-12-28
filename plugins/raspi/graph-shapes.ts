// What the tiles' graphs (graphs.tsx) work out before they draw.
/** The ends for a `Line` that follows its values, at least `span` apart so that noise stays small. */
export function around(values: readonly (number | null)[], span: number): { from: number; to: number } {
	const known = values.filter((value) => value !== null);
	if (known.length === 0) return { from: 0, to: span };
	const low = Math.min(...known);
	const high = Math.max(...known);
	const spare = Math.max(span - (high - low), 0) / 2;
	return { from: low - spare, to: high + spare };
}

/** The stretches of true, so that thirty minutes of it are one shape. */
export function runs(values: readonly (boolean | null)[]): { start: number; length: number }[] {
	const found: { start: number; length: number }[] = [];
	values.forEach((value, at) => {
		if (value !== true) return;
		const last = found.at(-1);
		if (last !== undefined && last.start + last.length === at) last.length += 1;
		else found.push({ start: at, length: 1 });
	});
	return found;
}
