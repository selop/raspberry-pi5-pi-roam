// The time a running turn is drawn at: the Raspberry Pi's, a little behind its records, so that they are there before their
// moment is drawn, whatever their way here took. Pure; all in ms.

/** How far the picture stays behind the newest record: loudness comes a quarter of a second at a time. */
export const BEHIND_MS = 450;
/** Further off than this it goes there at once: the page was hidden, or came in the middle of a turn. */
const JUMP_MS = 1500;
/** How fast it makes up for less. */
const CATCH_UP_MS = 400;
/** How fast a change of what is shown fades into the next. */
const EASE_MS = 150;

export type Clock = {
	/** The turn it runs for, by its start. */
	readonly start: number;
	/** The Raspberry Pi's clock less this page's, by the record that took the least time to get here. */
	readonly ahead: number;
	/** What is drawn now. */
	readonly at: number;
};

/** The clock once a record of `last` is here at `now`, this page's clock. */
export function heardAt(clock: Clock | undefined, start: number, last: number, now: number): Clock {
	const ahead = last - now;
	if (clock?.start !== start) return { start, ahead, at: Math.max(start, last - BEHIND_MS) };
	return ahead > clock.ahead ? { ...clock, ahead } : clock;
}

/** The clock `passed` later, at `now`: it runs at the speed of time, a little faster while behind, and never back. */
export function movedOn(clock: Clock, now: number, passed: number, end: number | null): Clock {
	const goal = Math.min(now + clock.ahead - BEHIND_MS, end ?? Number.POSITIVE_INFINITY);
	const off = goal - clock.at;
	if (off <= 0) return clock;
	if (off > JUMP_MS) return { ...clock, at: goal };
	const late = Math.max(off - passed, 0);
	return { ...clock, at: Math.min(goal, clock.at + passed + late * (1 - Math.exp(-passed / CATCH_UP_MS))) };
}

/**
 * A number on the screen that follows another exactly, and glides when that begins to mean something else (`key`), instead
 * of jumping there.
 */
export class Glide {
	#key: string | undefined;
	#value = 0;
	#off = 0;

	/** Its value after `passed`; an endless `passed` arrives. */
	to(target: number, key: string, passed: number): number {
		if (this.#key !== undefined && this.#key !== key) this.#off = this.#value - target;
		this.#key = key;
		this.#off *= Math.exp(-passed / EASE_MS);
		if (Math.abs(this.#off) < 1) this.#off = 0;
		this.#value = target + this.#off;
		return this.#value;
	}
}
