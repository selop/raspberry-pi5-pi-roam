export type MadeUpTurn = {
	readonly words: string;
	readonly filler?: string;
	readonly search?: boolean;
	readonly answer: readonly string[];
};
export const TURNS: readonly MadeUpTurn[];
export function linesOf(turn: MadeUpTurn, begun: number, by?: string): string[];
export function earlierTalk(now: number): string[];
export function talk(say: (line: string) => void, n?: number): void;
