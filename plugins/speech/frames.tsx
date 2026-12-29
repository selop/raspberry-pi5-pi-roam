// Draws what moves in a turn, frame by frame. React renders when a record comes; in between, each moving part changes its own
// element here, so that nothing else is rendered sixty times a second.
import { createContext, type ReactNode, useContext, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { type Clock, heardAt, movedOn } from "./clock.ts";
import type { Turn } from "./schema.ts";

/** Draws at `at`, on the Raspberry Pi's clock, `passed` ms after the frame before; endless: at once, without gliding. */
type Draw = (at: number, passed: number) => void;

/** After a turn ended the parts still glide into place. */
const SETTLE_MS = 1500;
/** Someone who wants less motion sees steps. */
const STEP_MS = 500;

type Parts = { readonly draws: Set<Draw>; at: number };
const Moving = createContext<Parts | null>(null);

type Props = { readonly turn: Turn; readonly live: boolean; readonly children: ReactNode };

export function Frames({ turn, live, children }: Props) {
	const [parts] = useState<Parts>(() => ({ draws: new Set(), at: 0 }));
	const clock = useRef<Clock>(undefined);
	/** When the last frame was: kept over the records, which come between two frames. */
	const drawn = useRef(0);
	const { start, last } = turn;
	const end = turn.end ?? (live ? null : last);
	useLayoutEffect(() => {
		const draw = (passed: number) => {
			for (const each of parts.draws) each(parts.at, passed);
		};
		const before = clock.current;
		const same = before?.start === start;
		if (live) clock.current = heardAt(before, start, last, performance.now());
		else if (!same) clock.current = { start, ahead: 0, at: end ?? last };
		parts.at = clock.current!.at;
		draw(same ? 0 : Number.POSITIVE_INFINITY);
		// Only a turn that was seen running has anything left to move.
		if (!live && !same) return;
		const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const until = live ? Number.POSITIVE_INFINITY : performance.now() + SETTLE_MS;
		if (!same) drawn.current = performance.now();
		let frame = requestAnimationFrame(function next(now) {
			frame = requestAnimationFrame(next);
			const passed = Math.max(now - drawn.current, 0);
			if (calm && passed < STEP_MS) return;
			drawn.current = now;
			clock.current = movedOn(clock.current!, now, passed, end);
			parts.at = clock.current.at;
			const settled = now > until && (end === null || parts.at >= end);
			draw(calm || settled ? Number.POSITIVE_INFINITY : passed);
			if (settled) cancelAnimationFrame(frame);
		});
		return () => cancelAnimationFrame(frame);
	}, [parts, start, last, end, live]);
	return <Moving value={parts}>{children}</Moving>;
}

/** Calls `draw` for every frame while something moves, and after each render, so that nothing shows undrawn. */
export function useDraw(draw: Draw): void {
	const parts = useContext(Moving)!;
	const now = useEffectEvent(draw);
	useLayoutEffect(() => {
		const each: Draw = (at, passed) => now(at, passed);
		parts.draws.add(each);
		return () => {
			parts.draws.delete(each);
		};
	}, [parts]);
	useLayoutEffect(() => {
		if (parts.at > 0) now(parts.at, 0);
	});
}
