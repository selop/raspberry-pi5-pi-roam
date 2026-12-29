// The outline of a sound, for an SVG path. Pure.

/** The least half height, so that silence is a line. */
const LEAST = 1.5;

const n = (value: number) => Number(value.toFixed(1));

/**
 * A closed shape around the middle line of a `height` high picture: as high as each of `values` (0 to 100 of it) at the
 * middle of its `step`, tapering off at both ends. Curves go from the middle between two values to the next one with the
 * value as their control point, so they never swing beyond what was measured.
 */
export function outline(values: readonly number[], step: number, height: number): string {
	if (values.length === 0) return "";
	const middle = height / 2;
	const halves = values.map((value) => Math.max((Math.min(value, 100) / 100) * middle, LEAST));
	const end = values.length * step;
	const points = halves.map((half, at) => ({ x: (at + 0.5) * step, half }));
	const top = [{ x: 0, half: LEAST }, ...points, { x: end, half: LEAST }];
	const side = (way: readonly { readonly x: number; readonly half: number }[], sign: 1 | -1) =>
		way
			.slice(1, -1)
			.map(({ x, half }, at) => {
				const next = way[at + 2]!;
				const last = at === way.length - 3;
				const to = last ? next : { x: (x + next.x) / 2, half: (half + next.half) / 2 };
				return `Q${n(x)} ${n(middle + sign * half)} ${n(to.x)} ${n(middle + sign * to.half)}`;
			})
			.join("");
	return `M0 ${n(middle - LEAST)}${side(top, -1)}L${n(end)} ${n(middle + LEAST)}${side(top.toReversed(), 1)}Z`;
}
