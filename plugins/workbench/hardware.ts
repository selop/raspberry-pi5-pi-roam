// The parts, in millimetres after Raspberry Pi's mechanical drawings, simplified to what one recognises: the Raspberry
// Pi 5 (its lower left corner at 0, 0, its ports at the front and the right), an AI HAT+ 2 over it, a Camera Module 3
// beside them, the ribbon cables between, an Active Cooler under the HAT, the power supply, a USB microphone, and a touch
// display on a ribbon cable behind them where there is one. `scene(open)` puts them together (0) or takes them apart (1).
import type { Model } from "./chip.ts";
import {
	type Color,
	type Flat,
	type Mark,
	moved,
	prism,
	rect,
	round,
	rounded,
	type Solid,
	sheet,
	type Vec,
} from "./solids.ts";

export type Part = "pi" | "hat" | "camera" | "cooler" | "supply" | "microphone" | "display";
/** The parts one can press, and what only holds them together. */
export type Piece = Part | "hat-cable" | "camera-cable" | "supply-cable" | "display-cable" | "screw";

const BOARD: Color = [0.47, 0.1, 156];
const HAT_BOARD: Color = [0.4, 0.085, 160];
const GOLD: Color = [0.76, 0.11, 85];
const TRACE: Color = [0.56, 0.1, 154];
const BLACK: Color = [0.27, 0.008, 250];
const CHIP: Color = [0.31, 0.01, 250];
const METAL: Color = [0.82, 0.006, 250];
const STEEL: Color = [0.68, 0.008, 250];
const SILK: Color = [0.95, 0.01, 120];
const DARK: Color = [0.2, 0.01, 250];
const WHITE: Color = [0.93, 0.006, 90];
const AMBER: Color = [0.72, 0.13, 62];
const BERRY: Color = [0.55, 0.2, 8];
const BLUE: Color = [0.55, 0.13, 250];

const TOP: Vec = [0, 0, 1];
const THICK = 1.6;

const words = (at: Vec, text: string, size: number, color: Color = SILK): Mark => ({
	kind: "text",
	side: TOP,
	at,
	text,
	size,
	color,
});
const line = (z: number, points: readonly Flat[], color: Color = TRACE, width = 0.9): Mark => ({
	kind: "line",
	side: TOP,
	points: points.map(([x, y]): Vec => [x, y, z]),
	color,
	width,
});
/** A mounting hole and its gold ring. */
const hole = (x: number, y: number, z: number): Mark[] => [
	{ kind: "area", side: TOP, points: round(x, y, 3).map(([a, b]): Vec => [a, b, z]), color: GOLD },
	{ kind: "area", side: TOP, points: round(x, y, 1.4).map(([a, b]): Vec => [a, b, z]), color: DARK },
];
/** A dark opening in a port's face: at the right (`x`) or the front (`y`). */
const opening = (face: "x" | "y", at: number, outline: readonly Flat[], color: Color = DARK): Mark => ({
	kind: "area",
	side: face === "x" ? [1, 0, 0] : [0, -1, 0],
	points: outline.map(([a, b]): Vec => (face === "x" ? [at, a, b] : [a, at, b])),
	color,
});

/** A part on a board: a box from (`x`, `y`) on height `z`. */
function chip(
	part: Part,
	color: Color,
	[x, y, z]: Vec,
	[width, depth, height]: Vec,
	marks: readonly Mark[] = [],
	radius = 0,
): Solid<Part> {
	const outline = radius === 0 ? rect(x, y, width, depth) : rounded(x, y, width, depth, radius);
	return prism(part, color, "z", outline, z, z + height, marks);
}

/** The 40 pins, `height` high, two and two in a black strip of a few pieces, so that what stands beside it sorts right. */
function header(part: Part, z: number, height: number): Solid<Part>[] {
	return Array.from({ length: 5 }, (_, piece) => {
		const x = 7.1 + piece * 10.16;
		const strip = chip(part, BLACK, [x, 49.9, z], [10.16, 5.1, 2.6]);
		const pins = [54.0, 51.4].flatMap((y) =>
			[0, 1, 2, 3].map((pin): Mark => {
				const at = x + 1.27 + pin * 2.54;
				return {
					kind: "line",
					side: TOP,
					points: [
						[at, y, z + 2.6],
						[at, y, z + height],
					],
					color: GOLD,
					width: 1.5,
				};
			}),
		);
		return { ...strip, high: [strip.high[0], strip.high[1], z + height], marks: pins };
	});
}

const HOLES: readonly Flat[] = [
	[3.5, 3.5],
	[61.5, 3.5],
	[3.5, 52.5],
	[61.5, 52.5],
];

function raspberryPi(): Solid<Part>[] {
	const z = THICK;
	const usb = (y: number, tongue: Color): Solid<Part> =>
		chip(
			"pi",
			METAL,
			[70.2, y, z],
			[17.5, 13.2, 15.4],
			[
				opening("x", 87.7, rounded(y + 1, z + 1.2, 11.2, 5.6, 0.5)),
				opening("x", 87.7, rounded(y + 1, z + 8.4, 11.2, 5.6, 0.5)),
				opening("x", 87.7, rect(y + 2, z + 4.6, 9.2, 1.4), tongue),
				opening("x", 87.7, rect(y + 2, z + 11.8, 9.2, 1.4), tongue),
			],
		);
	return [
		prism("pi", BOARD, "z", rounded(0, 0, 85, 56, 3), 0, z, [
			...HOLES.flatMap(([x, y]) => hole(x, y, z)),
			line(z, [
				[24, 41],
				[24, 45],
				[20, 48.5],
			]),
			line(z, [
				[27, 41],
				[27, 46],
				[29, 49],
			]),
			line(z, [
				[30, 41],
				[30, 45],
				[33, 48.5],
			]),
			line(z, [
				[44, 28],
				[50, 28],
				[54, 31],
			]),
			line(z, [
				[44, 25],
				[51, 25],
				[55, 29],
			]),
			line(z, [
				[64, 33],
				[68, 33],
				[70, 35],
			]),
			line(z, [
				[64, 30],
				[70, 30],
			]),
			line(z, [
				[18, 27],
				[10, 27],
				[7, 30],
			]),
			line(z, [
				[18, 30],
				[11, 30],
				[7, 33],
			]),
			line(z, [
				[47.5, 18],
				[47.5, 21],
				[44, 24],
			]),
			words([19, 43, z], "Raspberry Pi 5", 3.6),
		]),
		// Processor, memory, I/O controller, power, radio.
		chip(
			"pi",
			METAL,
			[18.5, 22, z],
			[17.5, 17.5, 1.8],
			[words([20.6, 30.4, z + 1.8], "BCM2712", 2.9, [0.45, 0.01, 250])],
			1,
		),
		chip("pi", CHIP, [37.6, 27, z], [6.4, 12, 1.1]),
		chip("pi", CHIP, [54.5, 25, z], [10, 10, 1.2], [words([56.6, 29, z + 1.2], "RP1", 3)], 0.4),
		chip("pi", CHIP, [11, 11, z], [6, 6, 1]),
		chip("pi", METAL, [8.5, 36.5, z], [9, 10, 1.6], [], 0.6),
		chip("pi", STEEL, [20, 10.5, z], [3.4, 3.4, 1.8]),
		chip("pi", STEEL, [24.8, 10.5, z], [3.4, 3.4, 1.8]),
		// The camera and display sockets, the PCIe socket, the fan's.
		chip("pi", BLACK, [45.8, 4.5, z], [3, 13.4, 2.8]),
		chip("pi", BLACK, [52.4, 4.5, z], [3, 13.4, 2.8]),
		chip("pi", BLACK, [1.2, 21.5, z], [3.4, 13, 2.6]),
		chip("pi", WHITE, [63.4, 42.2, z], [4.6, 5.4, 4]),
		// Power, the two HDMI, and the button's little block.
		chip("pi", METAL, [6.7, -1.2, z], [9, 7.4, 3.2], [opening("y", -1.2, rounded(7.6, z + 0.6, 7.2, 2, 1))], 0),
		chip("pi", METAL, [22.5, -1.2, z], [6.6, 7.6, 3.2], [opening("y", -1.2, rect(23.3, z + 0.7, 5, 1.8))]),
		chip("pi", METAL, [35.9, -1.2, z], [6.6, 7.6, 3.2], [opening("y", -1.2, rect(36.7, z + 0.7, 5, 1.8))]),
		// Network and USB.
		chip(
			"pi",
			METAL,
			[66, 2.4, z],
			[21.4, 15.9, 13.4],
			[
				opening("x", 87.4, rounded(4.3, z + 2.2, 12, 8.4, 0.6)),
				opening("x", 87.4, rect(4.6, z + 11.2, 2.4, 1.2), [0.75, 0.17, 145]),
				opening("x", 87.4, rect(13.6, z + 11.2, 2.4, 1.2), [0.8, 0.14, 80]),
			],
		),
		usb(21.6, BLUE),
		usb(39.6, BLACK),
		...header("pi", z, 9),
	];
}

function hat(): Solid<Part>[] {
	const z = THICK;
	return [
		prism("hat", HAT_BOARD, "z", rounded(0, 0, 65, 56.5, 3), 0, z, [
			...HOLES.flatMap(([x, y]) => hole(x, y, z)),
			line(z, [
				[5, 25],
				[14, 25],
				[17, 22],
			]),
			line(z, [
				[5, 28],
				[21, 28],
			]),
			line(z, [
				[5, 31],
				[14, 31],
				[17, 34],
			]),
			line(z, [
				[43, 24],
				[47, 24],
			]),
			line(z, [
				[43, 28],
				[47, 28],
			]),
			line(z, [
				[43, 32],
				[47, 32],
			]),
			line(z, [
				[28, 39],
				[28, 43],
				[24, 47],
			]),
			line(z, [
				[34, 39],
				[34, 43],
				[38, 47],
			]),
			words([10, 6.5, z], "AI HAT+ 2", 4.6),
		]),
		// The Hailo: its carrier, its lid. Its memory beside it.
		chip("hat", CHIP, [21, 17, z], [22, 22, 1], [], 0.6),
		chip(
			"hat",
			[0.5, 0.012, 250],
			[23.4, 19.4, z + 1],
			[17.2, 17.2, 1.3],
			[words([25.3, 28, z + 2.3], "HAILO", 4.5, WHITE), words([27.3, 23.4, z + 2.3], "10H", 3.6, GOLD)],
			1.4,
		),
		chip("hat", BLACK, [1.2, 21.5, z], [3.4, 13, 2.2]),
		chip("hat", STEEL, [45, 6, z], [4.4, 4.4, 2.2]),
		chip("hat", STEEL, [51.4, 6, z], [4.4, 4.4, 2.2]),
		chip("hat", CHIP, [11, 38, z], [5, 5, 1]),
		...header("hat", z, 7.6),
	];
}

/** The camera, upright, looking along +x; its board's middle at y 11, where the cable leaves for the Raspberry Pi. */
function camera(): Solid<Part>[] {
	const right: Vec = [1, 0, 0];
	const ring = (y: number, z: number): Mark[] => [
		{ kind: "area", side: right, points: round(y, z, 2).map(([a, b]): Vec => [1.2, a, b]), color: GOLD },
		{ kind: "area", side: right, points: round(y, z, 1.1).map(([a, b]): Vec => [1.2, a, b]), color: DARK },
	];
	return [
		prism("camera", BOARD, "x", rounded(-1.5, 0, 25, 23.9, 2), 0, 1.2, [
			...ring(0.5, 21.9),
			...ring(21.5, 21.9),
			...ring(0.5, 9.4),
			...ring(21.5, 9.4),
		]),
		prism("camera", BLACK, "x", rect(1, 0.8, 20, 3.2), 1.2, 3.4),
		prism("camera", CHIP, "x", rounded(5.4, 8.8, 11.2, 11.2, 0.8), 1.2, 5.2),
		prism("camera", STEEL, "x", round(11, 14.4, 5), 5.2, 7),
		prism("camera", BLACK, "x", round(11, 14.4, 4.3), 7, 8.4, [
			{
				kind: "area",
				side: right,
				points: round(11, 14.4, 3).map(([a, b]): Vec => [8.4, a, b]),
				color: [0.24, 0.06, 285],
			},
			{ kind: "area", side: right, points: round(11, 14.4, 1.5).map(([a, b]): Vec => [8.4, a, b]), color: DARK },
			{
				kind: "area",
				side: right,
				points: round(12.4, 15.8, 0.6, 10).map(([a, b]): Vec => [8.4, a, b]),
				color: WHITE,
			},
		]),
	];
}

/** The two memory chips where they are on the HAT, each with its cells. */
const MEMORY: readonly Flat[] = [
	[47, 17.6],
	[47, 29.4],
];
const [ROWS, COLUMNS] = [4, 3] as const;
/** How many cells light up in all, for a memory `full` from 0 to 1: at least one as soon as anything is in it. */
export const lit = (full: number): number => Math.min(CELLS, Math.ceil(full * CELLS));
const CELLS = MEMORY.length * ROWS * COLUMNS;

/** The HAT's memory: as many of its cells gold as it is `full` (0 to 1); none drawn while that isn't known. */
function memory(full: number | null): Solid<Part>[] {
	const top = THICK + 1.1;
	return MEMORY.map(([x, y], at) =>
		chip(
			"hat",
			BLACK,
			[x, y, THICK],
			[9, 9.6, 1.1],
			full === null
				? []
				: Array.from({ length: ROWS * COLUMNS }, (_, cell): Mark => {
						const [column, row] = [cell % COLUMNS, Math.floor(cell / COLUMNS)];
						const on = at * ROWS * COLUMNS + cell < lit(full);
						return {
							kind: "area",
							side: TOP,
							points: rect(x + 0.9 + column * 2.5, y + 0.8 + row * 2.1, 2, 1.6).map(
								([a, b]): Vec => [a, b, top],
							),
							color: on ? [0.84, 0.15, 88] : [0.36, 0.012, 250],
						};
					}),
		),
	);
}

/** The most small plates drawn, however many models there are. */
const PLATES = 6;

/** The models on the chip as plates over it, `rise` (0 to 1) up: the small ones, then each language model with its name. */
function plates(models: readonly Model[], rise: number): Solid<Part>[] {
	if (rise < 0.05) return [];
	const others = models.filter(({ language }) => !language).slice(0, PLATES);
	const languages = models.filter(({ language }) => language);
	let z = THICK + 2.3 + 5 * rise;
	return [
		...others.map(() => {
			const plate = chip("hat", GOLD, [24.4, 20.4, z], [15.2, 15.2, 0.9], [], 2);
			z += 0.9 + 1.7 * rise;
			return plate;
		}),
		...languages.map(({ name }) => {
			const height = 2.8;
			const size = Math.min(4, 19 / (name.length * 0.56));
			const plate = chip(
				"hat",
				BERRY,
				[21, 17, z],
				[22, 22, height],
				[words([32 - (name.length * size * 0.56) / 2, 27, z + height], name, size, WHITE)],
				3,
			);
			z += height + 2 * rise;
			return plate;
		}),
	];
}

/** The Active Cooler: its heatsink's fins, and the blower beside them. */
function cooler(): Solid<Part>[] {
	const [low, high] = [3.6, 12.6];
	const middle: Flat = [20.4, 29.4];
	const turned = (angle: number, radius: number): Vec => [
		middle[0] + radius * Math.cos(angle),
		middle[1] + radius * Math.sin(angle),
		high,
	];
	return [
		chip("cooler", METAL, [8, 18, low], [50, 23, 1.6], [], 2),
		...Array.from({ length: 8 }, (_, fin) =>
			chip("cooler", METAL, [33.5, 18.6 + fin * 2.85, low + 1.6], [24, 1.2, 6.6]),
		),
		chip(
			"cooler",
			BLACK,
			[9, 18.6, low + 1.6],
			[23, 21.8, high - low - 1.6],
			[
				{ kind: "area", side: TOP, points: round(...middle, 9.4).map(([a, b]): Vec => [a, b, high]), color: DARK },
				...Array.from({ length: 13 }, (_, blade): Mark => {
					const angle = (blade / 13) * 2 * Math.PI;
					return {
						kind: "line",
						side: TOP,
						points: [turned(angle, 4.4), turned(angle + 0.4, 8.6)],
						color: [0.5, 0.01, 250],
						width: 1.6,
					};
				}),
				{ kind: "area", side: TOP, points: round(...middle, 4).map(([a, b]): Vec => [a, b, high]), color: STEEL },
			],
			3,
		),
	];
}

/** The power supply on the floor, beside the Raspberry Pi's power socket. */
const BRICK = { x: -42, y: -44, z: -14, side: 28, height: 18 } as const;
const PLASTIC: Color = [0.88, 0.006, 90];

/** The supply, and its cable with the plug `out` mm from the socket. */
function supply(out: number): Solid<Piece>[] {
	const { x, y, z, side, height } = BRICK;
	const top = z + height;
	const plug = -1.4 - out;
	// Out of the brick's right side, along the floor, up to the socket.
	const from: Vec = [x + side, y + side / 2, z + 5];
	const to: Vec = [11.2, plug - 11, 3.2];
	const steps = 14;
	const points = Array.from({ length: steps + 1 }, (_, step): Vec => {
		const t = step / steps;
		const at = (a: number, b: number, c: number, d: number): number =>
			(1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
		return [
			at(from[0], from[0] + 16, to[0], to[0]),
			at(from[1], from[1], to[1] - 16, to[1]),
			at(from[2], -14, -10, to[2]),
		];
	});
	return [
		prism<Piece>("supply", PLASTIC, "z", rounded(x, y, side, side, 5), z, top, [
			words([x + 5.5, y + 12, top], "USB-C", 5.5, [0.5, 0.01, 250]),
		]),
		...points.slice(1).map((end, at): Solid<Piece> => {
			const start = points[at]!;
			const length = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
			const [a, b] = [((end[1] - start[1]) / length) * 1.3, ((start[0] - end[0]) / length) * 1.3];
			return sheet<Piece>("supply-cable", PLASTIC, [
				[start[0] + a, start[1] + b, start[2]],
				[start[0] - a, start[1] - b, start[2]],
				[end[0] - a, end[1] - b, end[2]],
				[end[0] + a, end[1] + b, end[2]],
			]);
		}),
		prism<Piece>("supply-cable", PLASTIC, "y", rounded(6.4, 0.6, 9.6, 5.2, 2), plug - 11, plug),
		...(out < 1 ? [] : [prism<Piece>("supply-cable", METAL, "y", rounded(7.2, 2, 8, 2.4, 1.1), plug, plug + 5)]),
	];
}

/** A USB microphone in the upper of the ports beside the header: its plug, its body, a neck and the foam on it. */
function microphone(): Solid<Part>[] {
	const [x, y, z] = [87.8, 46.2, 12.8];
	const along = (color: Color, radius: number, from: number, to: number): Solid<Part> =>
		prism("microphone", color, "x", round(y, z, radius, 16), x + from, x + to);
	const head = x + 11;
	return [
		prism("microphone", METAL, "x", rounded(y - 5.4, z - 2.2, 10.8, 4.4, 0.5), x - 9, x),
		prism("microphone", [0.56, 0.01, 250], "x", rounded(y - 6.4, z - 3.4, 12.8, 6.8, 1.4), x, x + 15, []),
		along(STEEL, 1.2, 15, 15.6),
		prism("microphone", STEEL, "z", round(head, y, 1.1, 12), z + 3.4, z + 14),
		// The foam: rings that round it off.
		...[2.6, 3.8, 4.3, 4.3, 3.7, 2.4].map((radius, ring) =>
			prism<Part>(
				"microphone",
				[0.44, 0.012, 250],
				"z",
				round(head, y, radius),
				z + 14 + ring * 1.7,
				z + 15.7 + ring * 1.7,
			),
		),
	];
}

/** The display's own measures: a small one of 800 by 480 (4.3 inches), so that it doesn't dwarf the board. */
const PANEL = { width: 106, height: 66, deep: 6, foot: 4 } as const;
/** What the display does: shows a picture, or is dark. */
export type Shows = "on" | "off";

/** The display, upright, its screen to the front; its lower left corner at 0, 0. */
function display(shows: Shows): Solid<Part>[] {
	const { width, height, deep, foot } = PANEL;
	const front: Vec = [0, -1, 0];
	const area = (outline: readonly Flat[], color: Color): Mark => ({
		kind: "area",
		side: front,
		points: outline.map(([x, z]): Vec => [x, 0, z + foot]),
		color,
	});
	const [left, low, wide, tall] = [5.5, 7, 95, 54];
	// A desktop: its bar with the menu and the clock, the sun over hills, a window.
	const picture: Mark[] = [
		area(rect(left, low, wide, tall), [0.42, 0.075, 250]),
		area(round(left + 25, low + 31, 7.5), AMBER),
		area(
			[
				[left, low],
				[left + wide, low],
				[left + wide, low + 12],
				[left + 62, low + 20],
				[left + 34, low + 9],
				[left, low + 16],
			],
			[0.35, 0.07, 255],
		),
		area(rect(left, low + tall - 5, wide, 5), WHITE),
		area(round(left + 3.4, low + tall - 2.5, 1.5, 12), BERRY),
		area(rect(left + 7, low + tall - 3.4, 9, 1.8), STEEL),
		area(rect(left + wide - 11, low + tall - 3.4, 8.5, 1.8), STEEL),
		area(rect(left + 53, low + 14, 35, 27), DARK),
		area(rect(left + 53, low + 38, 35, 3), WHITE),
		...[17, 26, 12, 21].map((long, line) =>
			area(rect(left + 56, low + 33 - line * 4.6, long, 1.7), line === 2 ? AMBER : [0.8, 0.16, 150]),
		),
	];
	const dark: Mark[] = [
		area(rect(left, low, wide, tall), DARK),
		area(
			[
				[left + 58, low],
				[left + 74, low],
				[left + wide, low + 34],
				[left + wide, low + tall],
			],
			[0.25, 0.01, 250],
		),
	];
	return [
		...[16, width - 28].map((at) => prism<Part>("display", STEEL, "y", rect(at, 0, 12, foot), -8, deep + 8)),
		prism("display", CHIP, "y", rounded(0, foot, width, height, 3.5), 0, deep, shows === "on" ? picture : dark),
	];
}

const DISPLAY = { on: display("on"), off: display("off") } as const;
const MICROPHONE = microphone();
const PI = raspberryPi();
const COOLER = cooler();
const HAT = hat();
const CAMERA = camera();

/** Halfway from `a` to `b` at 0.5. */
const between = (a: number, b: number, at: number): number => a + (b - a) * at;

/** How far each part is from where the Raspberry Pi's corner is. */
export function offsets(open: number): Readonly<Record<Part, Vec>> {
	return {
		pi: [0, 0, 0],
		hat: [0, 0, between(14.5, 46, open)],
		cooler: [0, 0, between(0, 11, open)],
		supply: [0, 0, 0],
		microphone: [between(0, 8, open), 0, 0],
		display: [-60, between(70, 86, open), -14],
		camera: [between(-22, -50, open), between(0, 2, open), between(15, 34, open)],
	};
}

/** A ribbon `width` wide along y around `middle`, through the points of a curve (`a` to `d`, pulled by `b` and `c`). */
function ribbon(
	piece: Piece,
	color: Color,
	middle: readonly [number, number],
	width: number,
	curve: readonly [Flat, Flat, Flat, Flat],
) {
	const steps = 16;
	const points = Array.from({ length: steps + 1 }, (_, step): Vec => {
		const t = step / steps;
		const at = (axis: 0 | 1): number =>
			(1 - t) ** 3 * curve[0][axis] +
			3 * (1 - t) ** 2 * t * curve[1][axis] +
			3 * (1 - t) * t ** 2 * curve[2][axis] +
			t ** 3 * curve[3][axis];
		return [at(0), between(middle[0], middle[1], t), at(1)];
	});
	return points.slice(1).map((to, at) => {
		const from = points[at]!;
		const half = width / 2;
		return sheet<Piece>(piece, color, [
			[from[0], from[1] - half, from[2]],
			[from[0], from[1] + half, from[2]],
			[to[0], to[1] + half, to[2]],
			[to[0], to[1] - half, to[2]],
		]);
	});
}

/** The display's flat cable, along the floor and between the boards: from under the display at `at` to the free ribbon socket. */
function displayCable(at: Vec): Solid<Piece>[] {
	const [x, bend] = [at[0] + 34, 11];
	const way: readonly Vec[] = [
		[x, at[1] + 4, -13],
		[x, at[1] - 10, -13],
		[x, 40, -13],
		// Round the corner, flat on the floor, then up over the board's edge.
		...[0, 1, 2, 3, 4].map((step): Vec => {
			const angle = (step * Math.PI) / 8;
			return [x + bend * (1 - Math.cos(angle)), 11.2 + bend * (1 - Math.sin(angle)), -13];
		}),
		[-10, 11.2, -9],
		[-5, 11.2, 0],
		[0, 11.2, 5.4],
		[10, 11.2, 6.2],
		[30, 11.2, 6.4],
		[46, 11.2, 7.4],
		[52, 11.2, 7.2],
		[53.9, 11.2, 4.4],
	];
	// Across it at each bend, so that its pieces meet.
	const edges = way.map((point, step): readonly [Vec, Vec] => {
		const [a, b] = [way[Math.max(0, step - 1)]!, way[Math.min(way.length - 1, step + 1)]!];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		const [across, along] = [((b[1] - a[1]) / length) * 5.5, ((a[0] - b[0]) / length) * 5.5];
		return [
			[point[0] + across, point[1] + along, point[2]],
			[point[0] - across, point[1] - along, point[2]],
		];
	});
	return edges.slice(1).map(([right, left], step) => {
		const [before, beside] = edges[step]!;
		return sheet<Piece>("display-cable", WHITE, [before, beside, left, right]);
	});
}

/** What the chip holds: how full its memory is (0 to 1, `null` unknown), its models, and how far their plates are up. */
export type Load = { readonly full: number | null; readonly models: readonly Model[]; readonly rise: number };
const UNKNOWN: Load = { full: null, models: [], rise: 0 };

/** Everything, together at 0 and apart at 1; a display only where one `shows` something or is dark. */
export function scene(open: number, { full, models, rise }: Load = UNKNOWN, shows?: Shows): Solid<Piece>[] {
	const at = offsets(open);
	const up = at.hat[2];
	const posts = HOLES.flatMap(([x, y]) => {
		const low = between(THICK, 15, open);
		const top = between(up + THICK, up + 17, open);
		return [
			prism<Piece>("screw", STEEL, "z", round(x, y, 2.4, 6), low, low + 12.6),
			prism<Piece>("screw", METAL, "z", round(x, y, 2.5, 14), top, top + 1.5),
			...(open < 0.15 ? [] : [prism<Piece>("screw", STEEL, "z", round(x, y, 1.1, 8), top - 5 * open, top)]),
		];
	});
	const [cx, cy, cz] = at.camera;
	return [
		...(shows === undefined
			? []
			: [...DISPLAY[shows].map((solid) => moved(solid, at.display)), ...displayCable(at.display)]),
		...PI,
		...COOLER.map((solid) => moved(solid, at.cooler)),
		...supply(9 * open),
		...MICROPHONE.map((solid) => moved(solid, at.microphone)),
		...posts,
		// From the HAT's edge round to the Raspberry Pi's PCIe socket.
		...ribbon("hat-cable", AMBER, [28, 28], 11, [
			[1.4, up + THICK + 1.2],
			[-13 - 6 * open, up + THICK + 1.5],
			[-13 - 6 * open, 4],
			[1.4, 3.4],
		]),
		// From under the camera to the Raspberry Pi's camera socket.
		...ribbon("camera-cable", WHITE, [cy + 11, 11.2], 12, [
			[cx + 2.4, cz + 1],
			[cx + 4, cz - between(9, 26, open)],
			[between(30, 40, open), between(9, 27, open)],
			[47.3, 4.4],
		]),
		...[...HAT, ...memory(full)].map((solid) => moved(solid, at.hat)),
		...CAMERA.map((solid) => moved(solid, at.camera)),
		...plates(models, open * rise).map((solid) => moved(solid, at.hat)),
	];
}

/** Where each part's label points to. */
export function anchors(open: number): Readonly<Record<Part, Vec>> {
	const at = offsets(open);
	return {
		pi: [87.4, 10, 5],
		microphone: [103 + at.microphone[0], 46.2, 12.8],
		hat: [40.6, 28, at.hat[2] + 3.9],
		cooler: [57.5, 29, at.cooler[2] + 9],
		supply: [BRICK.x + 7, BRICK.y, BRICK.z + 7],
		display: [at.display[0] + 1, at.display[1], at.display[2] + 58],
		camera: [at.camera[0] + 1.2, at.camera[1] - 1.5, at.camera[2] + 16],
	};
}
