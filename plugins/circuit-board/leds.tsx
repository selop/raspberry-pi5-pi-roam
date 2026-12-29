// A session's state as the status LED of a board (leds.css draws it): the mark every list shows, and in the rail an
// amber one on a session that asked the reader something they haven't answered.
import { Tooltip } from "@earendil-works/elanor-react";
import {
	type FacetSelf,
	RequestInbox,
	type RequestInboxPage,
	type SessionId,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { messages as sessionsMessages } from "@earendil-works/pi-roam/v1/sessions";
import {
	Components,
	componentOf,
	PageConnection,
	pageHold,
	useAction,
	useHeld,
	useMe,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { SessionMark, type SessionMarkProps, useFailureWords } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useLayoutEffect, useState } from "react";
import "./leds.css";
import { messages } from "./leds-messages.ts";

/** Puts the LEDs on the page: in the sessions' marks' place, and the hold that lights the amber ones. */
export function leds(self: FacetSelf): void {
	self.contribute(Components, [componentOf(SessionMark, Led, { replaces: true })]);
	pageHold(self, AskingHold);
}

/** How long a pointer rests on a failed mark before its reason shows, as on Pi Roam's own. */
const HINT_DELAY_MS = 300;

/** Status `status` as an LED, named and explained as Pi Roam's own mark; an idle one is its empty slot. */
function Led({ status, reason }: SessionMarkProps) {
	const { t } = useMessages(sessionsMessages);
	const why = useFailureWords(reason === undefined ? undefined : { reason }) ?? reason;
	if (status === "idle") return <span aria-hidden data-board-led="" data-session-mark={status} />;
	if (status !== "failed")
		return (
			<span
				aria-label={t(status === "unread" ? "markUnread" : "markWorking")}
				data-board-led=""
				data-session-mark={status}
				role="img"
			/>
		);
	const mark = (
		<span
			aria-label={why === undefined ? t("markFailed") : t("markFailedWhy", why)}
			data-board-led=""
			data-session-mark={status}
			role="img"
		/>
	);
	if (why === undefined) return mark;
	return (
		<Tooltip.Root>
			<Tooltip.Trigger delay={HINT_DELAY_MS} render={mark} />
			<Tooltip.Portal>
				<Tooltip.Positioner side="top">
					<Tooltip.Popup data-session-mark-reason>{why}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

type Page = Static<typeof RequestInboxPage>;

/** The most requests one read of the Inbox answers. */
const PAGE = 100;

/**
 * The sessions with an open request the reader can answer: what their Inbox counts, by the session that asked. One hold
 * for the page, the one the coding app's Inbox has, read again when it changes.
 */
function useAsking(): ReadonlySet<SessionId> {
	const me = useMe();
	const hold = useHeld(RequestInbox, me?.kind === "person" ? {} : undefined, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const connection = useRegistry(PageConnection);
	const connected = connection === undefined || connection === "connected";
	const { overlap } = useAction(held);
	const [asking, setAsking] = useState<ReadonlySet<SessionId>>(NONE);
	useEffect(() => {
		// Without a connection the last answer stays, as the rest of the page does.
		if (!connected) return;
		if (held === undefined || revision === undefined) return setAsking(NONE);
		let active = true;
		void (async () => {
			const found = new Set<SessionId>();
			let after: { readonly after?: NonNullable<Page["next"]> } | undefined = {};
			while (after !== undefined) {
				const cursor = after;
				const reply = await overlap((ctx) => held.plain.actionablePage({ ...cursor, limit: PAGE }, ctx));
				if (!active) return;
				// What can't be read is not claimed.
				if (reply.kind !== "done") return setAsking(NONE);
				const page: Page = reply.value;
				for (const { conversation } of page.rows) if (conversation !== undefined) found.add(conversation.session);
				after = page.next === undefined ? undefined : { after: page.next };
			}
			setAsking(found);
		})();
		return () => {
			active = false;
		};
	}, [held, revision, connected, overlap]);
	return asking;
}

const NONE: ReadonlySet<SessionId> = new Set();

/**
 * Lights the rows of the sessions that ask, by a stylesheet naming them: a row's mark gets the row alone, and a hold per
 * row would be one request each. The page allows no `<style>`; a constructed sheet it does.
 */
function AskingHold() {
	const asking = useAsking();
	const { t } = useMessages(messages);
	const rules = askingRules([...asking], t("needsYou"));
	useLayoutEffect(() => {
		if (rules === "") return;
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(rules);
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
		};
	}, [rules]);
	return null;
}

/**
 * The rules for the rows of `sessions`: `--led-asks` lights the slot (leds.css), the time gives way as it does to any
 * mark, still read aloud, and the row's name says it in words (`content`'s alternative text). A failed row stays red.
 */
function askingRules(sessions: readonly SessionId[], words: string): string {
	if (sessions.length === 0) return "";
	const rows = `:is(${sessions.map((session) => `[data-coding-row=${JSON.stringify(session)}]`).join(", ")})`;
	const status = `${rows} ~ * [data-coding-status]`;
	return `
${status} { --led-asks: ""; }
${status}:empty { display: inline-grid; flex: none; min-inline-size: var(--semantic-dimension-size-icon); }
${status}:empty + * {
	position: absolute;
	inline-size: 1px;
	block-size: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
${status} > [data-session-mark]:not([data-session-mark="failed"]) {
	--led: var(--led-amber);
	--led-forced: var(--led-forced-asks);
	--led-blink: none;
}
${rows} [data-coding-row-name]::after { content: "" / ${JSON.stringify(`, ${words}`)}; }
`;
}
