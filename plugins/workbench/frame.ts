// Which part of the scene the picture shows. Pure.
import { type Shows, scene } from "./hardware.ts";
import type { Flat, View } from "./solids.ts";

export type Frame = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** The whole picture, with room for the labels at its sides. */
export const WHOLE: Frame = { x: 0, y: 0, width: 760, height: 400 };

/** The same with a display behind the hardware: taller by what it stands out. The labels keep to the lower 400 (`.labels`). */
export const WITH_DISPLAY: Frame = { x: 0, y: -62, width: 760, height: 462 };

/** Room around the hardware where the picture is cut close to it. */
const MARGIN = 9;

/** The frame close around the hardware as `seen`, `open` as far, but for the supply: on a narrow screen it is as large as it gets. */
export function closeUp(open: number, seen: View, shows?: Shows): Frame {
	const points = scene(open, undefined, shows)
		.filter(({ part }) => part !== "supply" && part !== "supply-cable")
		.flatMap(({ faces }) => faces.flatMap((face) => face.points.map(seen.project)));
	const [across, down] = [points.map(([x]: Flat) => x), points.map(([, y]: Flat) => y)];
	const [left, top] = [Math.min(...across) - MARGIN, Math.min(...down) - MARGIN];
	return { x: left, y: top, width: Math.max(...across) + MARGIN - left, height: Math.max(...down) + MARGIN - top };
}
