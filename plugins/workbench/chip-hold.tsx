// What is on the Hailo chip right now, from a camera's thing: its program's last word on what it loaded, and the chip's
// own on its memory, asked every half minute while someone looks.
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { Chip } from "../raspi/sight/schema.ts";
import { type Model, modelsOf } from "./chip.ts";
import { KINDS, type Target } from "./targets.ts";

/** Known once the chip answered; `models` is `null` where a program uses it and didn't say with what. */
export type ChipNow = { readonly models: readonly Model[] | null; readonly memory: Chip["memory"] };

const EVERY_MS = 30_000;
const SIGHT = ["sight"] as const;

/** Tells `onChip` what is on the chip, `null` while that isn't known; draws nothing. */
export function ChipHold({
	target,
	onChip,
}: {
	readonly target: Extract<Target, { kind: "open" }>;
	readonly onChip: (chip: ChipNow | null) => void;
}) {
	// Every use case's kind has one shape (`raspi/sight/define.ts`).
	const Kind = KINDS[target.of] as (typeof KINDS)["detection"];
	const hold = useThing(Kind, target.found.workspace, target.found.thing, SIGHT);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const online = held?.data.sight.online === true;
	const loaded = held?.data.sight.loaded ?? null;
	const action = useAction();
	const [chip, setChip] = useState<Chip | null>(null);
	const ask = useEffectEvent(async (signal: AbortSignal) => {
		const read = held?.can.read;
		if (read === undefined || document.hidden) return;
		const answer = await action.overlap((ctx) => read.chip({}, withAbortSignal(signal, ctx)));
		if (!signal.aborted && answer.kind === "done") setChip(answer.value);
	});
	// Also as soon as the program says it loaded or unloaded something.
	const said = loaded?.at;
	useEffect(() => {
		void said;
		if (!online) {
			setChip(null);
			return;
		}
		const gone = new AbortController();
		void ask(gone.signal);
		const timer = setInterval(() => void ask(gone.signal), EVERY_MS);
		return () => {
			clearInterval(timer);
			gone.abort();
		};
	}, [online, said]);
	// Until the program's log is read, an empty chip and one not known yet look the same.
	const works = held?.data.sight.ready === true && chip !== null && chip.fault === null;
	const memory = chip?.memory ?? null;
	const idle = chip?.users.length === 0;
	// A program that was killed never says it unloaded: its word counts while someone holds the chip. One that holds it
	// and said nothing (its service isn't watched, or it prints no such line) leaves the models unknown.
	const models = idle ? "" : (loaded?.models ?? null);
	useEffect(() => {
		onChip(works ? { models: models === null ? null : modelsOf(models), memory } : null);
	}, [works, models, memory, onChip]);
	useEffect(() => () => onChip(null), [onChip]);
	return null;
}
