import { useEffect, useRef, useState } from "react";

const still = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `target`, reached from `start` (and from then on from where it is) in `ms`, slowing down; at once with reduced motion. */
export function useGlide(target: number, start: number, ms: number): number {
	const [value, setValue] = useState(() => (still() ? target : start));
	const now = useRef(value);
	now.current = value;
	useEffect(() => {
		const from = now.current;
		if (from === target) return;
		if (still()) {
			setValue(target);
			return;
		}
		let began: number | undefined;
		let frame = requestAnimationFrame(function step(time) {
			began ??= time;
			const share = Math.min(1, (time - began) / ms);
			setValue(share === 1 ? target : from + (target - from) * (1 - (1 - share) ** 3));
			if (share < 1) frame = requestAnimationFrame(step);
		});
		return () => cancelAnimationFrame(frame);
	}, [target, ms]);
	return value;
}
