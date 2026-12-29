// The middle of the page: what was heard, and below it what is said, word by word as it sounds.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import { useDraw } from "./frames.tsx";
import { messages } from "./messages.ts";
import type { Turn } from "./schema.ts";
import styles from "./stage-view.module.css";
import { heardWords, saidWords, type Word } from "./words.ts";

type Props = { readonly turn: Turn; readonly live: boolean; readonly pace: number };

export function StageView({ turn, live, pace }: Props) {
	const { t } = useMessages(messages);
	const heard = heardWords(turn);
	const said = saidWords(turn, pace);
	return (
		<section aria-label={t("speech")} className={styles.stage}>
			<div className={styles.heard} data-partial={turn.heard === null ? "" : undefined}>
				<Streamed live={live} words={heard} />
			</div>
			<div className={styles.said}>
				{said.length > 0 ? (
					<Streamed live={live} words={said} />
				) : live ? (
					<p className={styles.waiting}>{doingNow(turn, t("listening"), t("thinking"))}</p>
				) : null}
			</div>
		</section>
	);
}

/** What happens while nothing is said yet. */
function doingNow({ paused, heard, doing }: Turn, listening: string, thinking: string): string {
	if (paused === null && heard === null) return listening;
	return `${doing.at(-1)?.text ?? thinking}…`;
}

/** Words that appear when their moment comes. All have their place from the start, so that no line breaks anew. */
function Streamed({ words, live }: { readonly words: readonly Word[]; readonly live: boolean }) {
	const box = useRef<HTMLDivElement>(null);
	const line = useRef(-1);
	useDraw((at) => {
		const { current: view } = box;
		if (view === null) return;
		let newest: HTMLElement | undefined;
		words.forEach(({ from }, n) => {
			const word = view.firstElementChild!.children[n] as HTMLElement | undefined;
			const here = from !== null && from <= at;
			if (word === undefined) return;
			if (here !== "here" in word.dataset) word.toggleAttribute("data-here", here);
			if (here) newest = word;
		});
		// The line that is spoken stays in view; a turn looked at again begins at its top.
		const top = live && newest !== undefined ? newest.offsetTop : 0;
		if (top === line.current || (!live && line.current > 0)) return;
		line.current = top;
		view.scrollTo({
			top: Math.max(top - view.clientHeight / 2 + (newest?.offsetHeight ?? 0) / 2, 0),
			behavior: "smooth",
		});
	});
	return (
		<div className={styles.view} ref={box}>
			<p>
				{words.map(({ text, from }, n) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a word is its place in what is said
					<span data-never={from === null && !live ? "" : undefined} key={n}>
						{text}{" "}
					</span>
				))}
			</p>
		</div>
	);
}
