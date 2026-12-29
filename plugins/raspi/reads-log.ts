// For the plugins that show what a program on a watched Pi prints: whether someone may read that Pi's log.
import type { CallerKey, Ctx, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type PiId, PiKind } from "./contract.ts";

/** Whether the caller may read that Raspberry Pi's log there: a thing that shows what is in it asks as it is made. */
export async function readsLog(
	ctx: Ctx<PiRoamPrincipal>,
	at: { readonly workspace: WorkspaceId; readonly thing: PiId; readonly callerKey: CallerKey },
): Promise<boolean> {
	const answer = await (await ctx.get(Things, {})).answerOf(at, ctx);
	return answer !== null && answer.kind === PiKind.name && answer.ticks.includes("logs");
}
