// A small isometric renderer: convex prisms in millimetres, seen from above, turned by a yaw, and painted back to front.
// Pure geometry, no page: `view(yaw)` projects, `paint` says what to draw in which order.

export type Vec = readonly [x: number, y: number, z: number];
export type Flat = readonly [a: number, b: number];
/** Lightness, chroma and hue, as `oklch()` takes them. */
export type Color = readonly [l: number, c: number, h: number];
export type Axis = "x" | "y" | "z";

/** Something flat on one side of a solid, shown while that side is: an outline, a line, or words along +x on a top. */
export type Mark = { readonly side: Vec } & (
	| { readonly kind: "area" | "line"; readonly points: readonly Vec[]; readonly color: Color; readonly width?: number }
	| { readonly kind: "text"; readonly at: Vec; readonly text: string; readonly size: number; readonly color: Color }
);

export type Solid<Part extends string = string> = {
	readonly part: Part;
	readonly color: Color;
	/** Its box, for the painting order. */
	readonly low: Vec;
	readonly high: Vec;
	readonly faces: readonly { readonly points: readonly Vec[]; readonly normal: Vec; readonly cap: boolean }[];
	readonly marks: readonly Mark[];
};

const AXES = { x: 0, y: 1, z: 2 } as const;

/** The point of `axis`'s plane (`a`, `b`: the two other axes in x, y, z order) at `along` on it. */
function lift(axis: Axis, [a, b]: Flat, along: number): Vec {
	return axis === "x" ? [along, a, b] : axis === "y" ? [a, along, b] : [a, b, along];
}

/** `outline` drawn out along `axis` from `from` to `to`. */
export function prism<Part extends string>(
	part: Part,
	color: Color,
	axis: Axis,
	outline: readonly Flat[],
	from: number,
	to: number,
	marks: readonly Mark[] = [],
): Solid<Part> {
	const area = outline.reduce((sum, [a, b], at) => {
		const [nextA, nextB] = outline[(at + 1) % outline.length]!;
		return sum + a * nextB - nextA * b;
	}, 0);
	const turn = Math.sign(area);
	const sides = outline.map((point, at) => {
		const next = outline[(at + 1) % outline.length]!;
		const length = Math.hypot(next[0] - point[0], next[1] - point[1]) || 1;
		const out: Flat = [(turn * (next[1] - point[1])) / length, (-turn * (next[0] - point[0])) / length];
		return {
			points: [lift(axis, point, from), lift(axis, next, from), lift(axis, next, to), lift(axis, point, to)],
			normal: lift(axis, out, 0),
			cap: false,
		};
	});
	const caps = [from, to].map((along) => ({
		points: outline.map((point) => lift(axis, point, along)),
		normal: lift(axis, [0, 0], along === to ? 1 : -1),
		cap: true,
	}));
	return { part, color, marks, faces: [...sides, ...caps], ...box([...caps[0]!.points, ...caps[1]!.points]) };
}

/** A flat piece with no thickness, the same from both sides (a bit of a ribbon cable). */
export function sheet<Part extends string>(part: Part, color: Color, points: readonly Vec[]): Solid<Part> {
	const [a, b, c] = points as [Vec, Vec, Vec];
	const [u, v] = [minus(b, a), minus(c, b)];
	const cross: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
	const length = Math.hypot(...cross) || 1;
	const normal = scale(cross, 1 / length);
	const faces = [normal, scale(normal, -1)].map((each) => ({ points, normal: each, cap: false }));
	return { part, color, marks: [], faces, ...box(points) };
}

function box(points: readonly Vec[]): { low: Vec; high: Vec } {
	const of = (pick: (...values: number[]) => number): Vec => [
		pick(...points.map((point) => point[0])),
		pick(...points.map((point) => point[1])),
		pick(...points.map((point) => point[2])),
	];
	return { low: of(Math.min), high: of(Math.max) };
}

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A rectangle with round corners of `radius`, from (`a`, `b`), as an outline. */
export function rounded(a: number, b: number, width: number, height: number, radius: number, steps = 4): Flat[] {
	const corners: [number, number, number][] = [
		[a + width - radius, b + height - radius, 0],
		[a + radius, b + height - radius, 1],
		[a + radius, b + radius, 2],
		[a + width - radius, b + radius, 3],
	];
	return corners.flatMap(([x, y, quarter]) =>
		Array.from({ length: steps + 1 }, (_, step): Flat => {
			const angle = ((quarter + step / steps) * Math.PI) / 2;
			return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
		}),
	);
}

/** A plain rectangle's outline. */
export const rect = (a: number, b: number, width: number, height: number): Flat[] => [
	[a, b],
	[a + width, b],
	[a + width, b + height],
	[a, b + height],
];

/** A circle's outline. */
export const round = (a: number, b: number, radius: number, steps = 24): Flat[] =>
	Array.from({ length: steps }, (_, step) => {
		const angle = (step / steps) * 2 * Math.PI;
		return [a + radius * Math.cos(angle), b + radius * Math.sin(angle)];
	});

/** `solid` moved by `by`. */
export function moved<Part extends string>(solid: Solid<Part>, by: Vec): Solid<Part> {
	if (by.every((each) => each === 0)) return solid;
	return {
		...solid,
		low: plus(solid.low, by),
		high: plus(solid.high, by),
		faces: solid.faces.map((face) => ({ ...face, points: face.points.map((point) => plus(point, by)) })),
		marks: solid.marks.map((mark) =>
			mark.kind === "text"
				? { ...mark, at: plus(mark.at, by) }
				: { ...mark, points: mark.points.map((point) => plus(point, by)) },
		),
	};
}

/** How the scene is seen: a true isometric view, the scene turned by `yaw` around `center`. */
export type View = {
	readonly project: (point: Vec) => Flat;
	/** From the scene towards who looks at it. */
	readonly towards: Vec;
	/** Where the light comes from: it stays with the viewer. */
	readonly light: Vec;
};

const HALF = Math.SQRT1_2;
/** The isometric view's sine and cosine down from the horizon. */
const [SIN, COS] = [1 / Math.sqrt(3), Math.sqrt(2 / 3)];

export function view(yaw: number, center: Vec, zoom: number, middle: Flat): View {
	const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
	const back = ([x, y, z]: Vec): Vec => [cos * x + sin * y, -sin * x + cos * y, z];
	return {
		project: (point) => {
			const [dx, dy, dz] = minus(point, center);
			const [x, y] = [cos * dx - sin * dy, sin * dx + cos * dy];
			return [middle[0] + zoom * HALF * (x + y), middle[1] - zoom * (HALF * SIN * (y - x) + COS * dz)];
		},
		towards: back([HALF * COS, -HALF * COS, SIN]),
		light: back([0.22, -0.55, 0.805]),
	};
}

/** One thing to draw, back to front. Paths are in the picture's units. */
export type Painted<Part extends string = string> = {
	/** Which of the solids it is, by its place among them. */
	readonly id: number;
	readonly part: Part;
	readonly shapes: readonly (
		| {
				readonly kind: "path";
				readonly d: string;
				readonly fill: string;
				readonly stroke: string;
				readonly width: number;
		  }
		| {
				readonly kind: "text";
				readonly text: string;
				readonly matrix: string;
				readonly size: number;
				readonly fill: string;
		  }
	)[];
};

const css = ([l, c, h]: Color, light = 1): string => `oklch(${(l * light * 100).toFixed(1)}% ${c} ${h})`;
const path = (points: readonly Flat[], close: boolean): string =>
	`M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}${close ? "Z" : ""}`;

/** What to draw of `solids` as `seen`, back to front. */
export function paint<Part extends string>(solids: readonly Solid<Part>[], seen: View): Painted<Part>[] {
	const ids = new Map(solids.map((solid, id) => [solid, id]));
	return ordered(solids, seen).map((solid) => {
		const { part, color, faces, marks } = solid;
		const shapes: Painted["shapes"][number][] = [];
		const shown = faces.filter((face) => dot(face.normal, seen.towards) > 1e-6);
		// Its sides first, then the cap over their seams.
		for (const face of [...shown].sort((a, b) => Number(a.cap) - Number(b.cap))) {
			const fill = css(color, 0.58 + 0.42 * Math.max(0, dot(face.normal, seen.light)) ** 0.8);
			const stroke = face.cap ? css(color, 1.18) : fill;
			shapes.push({ kind: "path", d: path(face.points.map(seen.project), true), fill, stroke, width: 0.5 });
		}
		for (const mark of marks) {
			if (dot(mark.side, seen.towards) <= 1e-6) continue;
			if (mark.kind === "text") {
				const [at, right, up] = [mark.at, plus(mark.at, [1, 0, 0]), plus(mark.at, [0, 1, 0])].map(seen.project) as [
					Flat,
					Flat,
					Flat,
				];
				const matrix = [right[0] - at[0], right[1] - at[1], at[0] - up[0], at[1] - up[1], ...at];
				shapes.push({
					kind: "text",
					text: mark.text,
					size: mark.size,
					fill: css(mark.color),
					matrix: `matrix(${matrix.map((each) => each.toFixed(3)).join(" ")})`,
				});
			} else {
				const area = mark.kind === "area";
				shapes.push({
					kind: "path",
					d: path(mark.points.map(seen.project), area),
					fill: area ? css(mark.color) : "none",
					stroke: area ? "none" : css(mark.color),
					width: mark.width ?? 0,
				});
			}
		}
		return { id: ids.get(solid) ?? 0, part, shapes };
	});
}

/**
 * `solids` back to front. Two whose pictures meet are ordered by a plane between their boxes; which plane doesn't
 * matter. A ring of three hiding each other keeps the order they were given in.
 */
export function ordered<Part extends string>(solids: readonly Solid<Part>[], seen: View): Solid<Part>[] {
	const pictures = solids.map(({ low, high }) => {
		const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((at) =>
			seen.project([at & 1 ? high[0] : low[0], at & 2 ? high[1] : low[1], at & 4 ? high[2] : low[2]]),
		);
		const [across, down] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
		return [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)] as const;
	});
	const meet = (a: number, b: number): boolean => {
		const [p, q] = [pictures[a]!, pictures[b]!];
		return p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
	};
	const done: Solid<Part>[] = [];
	const state = new Uint8Array(solids.length);
	const visit = (at: number): void => {
		if (state[at] !== 0) return;
		state[at] = 1;
		for (let other = 0; other < solids.length; other++)
			if (state[other] === 0 && meet(at, other) && behind(solids[other]!, solids[at]!, seen.towards)) visit(other);
		done.push(solids[at]!);
	};
	for (let at = 0; at < solids.length; at++) visit(at);
	return done;
}

/** Whether `a` lies behind `b`, by the first plane found between them; no plane (one in the other): it doesn't. */
function behind(a: Solid, b: Solid, towards: Vec): boolean {
	for (const axis of [AXES.z, AXES.x, AXES.y]) {
		if (Math.abs(towards[axis]) < 1e-6) continue;
		if (a.high[axis] <= b.low[axis] + 0.01) return towards[axis] > 0;
		if (b.high[axis] <= a.low[axis] + 0.01) return towards[axis] < 0;
	}
	return false;
}
