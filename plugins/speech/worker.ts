// The pipeline's tools for a session's agents: make one on a watched Raspberry Pi, and read its turns.
import {
	agentTool,
	arr,
	defineFacet,
	int,
	obj,
	opt,
	str,
	until,
	Workspace,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { PiId } from "../raspi/contract.ts";
import { PipelineId, PipelineKind } from "./contract.ts";
import { Now, TURNS_MAX, Turn } from "./schema.ts";

export default defineFacet((_host, self) =>
	thingTools(self, PipelineKind, {
		description: "A voice assistant on a Raspberry Pi: what it heard and said, and how long each stage took.",
		instructions:
			"A pipeline shows the records a voice assistant prints into the journal of a watched Raspberry Pi (`[TALKS] " +
			"{json}`; the docs of `selop.speech` say where the format is, for a program of your own). They hold what people " +
			"said in a room: read them only for what you were asked.",
		tools: ({ here }) => [make(here), read()],
	}),
);

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Shows the voice assistant of a watched Raspberry Pi (\`pi\` from ${agentTool(Workspace.name, "things")}, kind ` +
			`selop__raspi__pi), in your session or in a place (${WORKSPACE_FROM}). Answers \`{ pipeline }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }), pi: PiId }),
		structuredOutputSchema: obj({ pipeline: PipelineId }),
		execute: async ({ workspace, name, pi }, _api, context) =>
			answered({
				pipeline: await chord(
					(ctx) => makeAsAgents(here, workspace, PipelineKind, { name, input: { pi } }, ctx),
					context,
				),
			}),
	});
}

function read() {
	return defineTool({
		name: "read",
		description:
			`A pipeline's newest turn and the last \`turns\` before it (3 when left out), the newest first (\`pipeline\` ` +
			`from ${agentTool(Workspace.name, "things")} or a make's answer). Times are the Raspberry Pi's, in epoch ms; ` +
			"loudness is 0 to 100, one value per 100 ms.",
		parameters: obj({ pipeline: PipelineId, turns: opt(int({ min: 0, max: TURNS_MAX })) }),
		structuredOutputSchema: obj({ now: Now, past: arr(Turn) }),
		execute: async ({ pipeline, turns = 3 }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const held = await getThingWith(PipelineKind, pipeline, "read", ctx);
					const now = await until(held.now, ({ ready }) => ready, ctx);
					const past = await until(held.past, () => true, ctx);
					return { now, past: past.slice(0, turns) };
				}, context),
			),
	});
}
