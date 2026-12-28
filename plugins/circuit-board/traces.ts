// The picture along the sidebar's foot: a Raspberry Pi's pin header, its mounting hole, and traces from the header to
// vias, their bends round. An SVG as text, for a CSS `url()`. One gold on both themes: it is see-through.

type Point = readonly [x: number, y: number];

const GOLD = "#c9a14a";
/** The picture's sides, as wide as the sidebar starts out. */
const SIZE = 304;
const PINS = 11;
/** The header's two rows. */
const ROWS = [262, 282] as const;
/** Where the traces leave their pins' columns, all at one height, so they run side by side. */
const BEND = 238;
/** The pin whose trace goes straight up, through a part of its own. */
const STRAIGHT = 4;
/** How high each pin's trace ends. */
const VIAS = [96, 150, 60, 122, 136, 120, 78, 132, 40, 104, 66] as const;

const pin = (index: number): number => 66 + 20 * index;

/** The column a pin's trace ends in: the pins before `STRAIGHT` go left, those after it right. */
function column(index: number): number {
	if (index === STRAIGHT) return pin(index);
	return index < STRAIGHT ? 24 + 11 * index : 165 + 11 * index;
}

/** A line through `points`, each corner between them rounded. */
function line(points: readonly Point[]): string {
	const [first, ...rest] = points;
	if (first === undefined) return "";
	let path = `M${first.join(" ")}`;
	for (const [index, corner] of rest.entries()) {
		const next = rest[index + 1];
		const before = points[index];
		if (next === undefined || before === undefined) path += `L${corner.join(" ")}`;
		else path += `L${towards(corner, before)}Q${corner.join(" ")} ${towards(corner, next)}`;
	}
	return path;
}

/** The point 12 from `from` towards `to`, or halfway where they are closer. */
function towards(from: Point, to: Point): string {
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const share = Math.min(12, length / 2) / length;
	return [0, 1].map((axis) => (from[axis]! + (to[axis]! - from[axis]!) * share).toFixed(1)).join(" ");
}

const circle = (x: number, y: number, r: number): string => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

/** The picture, as an SVG document. */
export function traces(): string {
	const pins = Array.from({ length: PINS }, (_, index) => index);
	const lines = pins.map((index) => {
		const [x, to, end] = [pin(index), column(index), VIAS[index]! + 3.5];
		if (index === STRAIGHT) return `M${x} 256V196M${x} 172V${end}`;
		return line([
			[x, 256],
			[x, BEND],
			[to, BEND - Math.abs(to - x)],
			[to, end],
		]);
	});
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" fill="none" stroke="${GOLD}">`,
		`<path stroke-width="1.5" stroke-linecap="round" stroke-opacity=".42" d="${lines.join("")}"/>`,
		`<g stroke-width="2" stroke-opacity=".6">${pins.map((index) => circle(column(index), VIAS[index]!, 3.5)).join("")}</g>`,
		`<rect x="${pin(STRAIGHT) - 6}" y="172" width="12" height="24" rx="5" stroke-width="1.5" stroke-opacity=".5"/>`,
		`<g stroke-width="3.5" stroke-opacity=".72">${pins.flatMap((index) => ROWS.map((y) => circle(pin(index), y, 4.6))).join("")}</g>`,
		`<g stroke-width="5" stroke-opacity=".6">${circle(28, 272, 11)}</g>`,
		"</svg>",
	].join("");
}
