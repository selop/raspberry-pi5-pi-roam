// The tools of a plugin's cameras for a session's agents: make one on a watched Raspberry Pi, read what it sees and ask
// its chip.
import {
	agentTool,
	type FacetSelf,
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
import { PiId } from "../contract.ts";
import { CameraId, type SightPlugin } from "./define.ts";
import { Chip, ENTRIES_MAX, type Session, Sight } from "./schema.ts";

type Kind = SightPlugin["Kind"];

/** Gives agents the tools of `plugin`'s cameras; `description` is what one shows, in a line. */
export function sightTools(self: FacetSelf, { Kind }: SightPlugin, description: string): void {
	thingTools(self, Kind, {
		description,
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [make(Kind, here), read(Kind), chip(Kind)],
	});
}

const INSTRUCTIONS =
	"A camera shows the records its program prints into the journal of a watched Raspberry Pi (`[SEES] {json}`; the " +
	"docs of `selop.hailo-detection` say where the format is, for a program of your own). They say who and what is in a " +
	"person's room: read them only for what you were asked.";

/** Where a camera's id comes from, as the tools' descriptions say it. */
const CAMERA_FROM = `\`camera\` from ${agentTool(Workspace.name, "things")} or a make's answer`;

function make(Kind: Kind, here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Shows the camera of a watched Raspberry Pi (\`pi\` from ${agentTool(Workspace.name, "things")}, kind ` +
			`selop__raspi__pi), in your session or in a place (${WORKSPACE_FROM}). Answers \`{ camera }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }), pi: PiId }),
		structuredOutputSchema: obj({ camera: CameraId }),
		execute: async ({ workspace, name, pi }, _api, context) =>
			answered({
				camera: await chord((ctx) => makeAsAgents(here, workspace, Kind, { name, input: { pi } }, ctx), context),
			}),
	});
}

function read(Kind: Kind) {
	return defineTool({
		name: "read",
		description:
			`What a camera saw (${CAMERA_FROM}): the newest result and the last \`sessions\` sessions (3 when left out, the ` +
			`newest first) with their descriptions and what was said, at most ${ENTRIES_MAX} in all, without the previews people see. Times are the Raspberry Pi's, in epoch ms.`,
		parameters: obj({ camera: CameraId, sessions: opt(int({ min: 1, max: ENTRIES_MAX })) }),
		structuredOutputSchema: Sight,
		execute: async ({ camera, sessions = 3 }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const { sight } = await getThingWith(Kind, camera, "read", ctx);
					const now = await until(sight, ({ ready }) => ready, ctx);
					// Thousands of hex digits, and nothing in them the result doesn't say better.
					const without = (session: Session): Session => ({
						...session,
						described: session.described.map((frame) => ({ ...frame, preview: null })),
					});
					return { ...now, preview: null, sessions: now.sessions.slice(0, sessions).map(without) };
				}, context),
			),
	});
}

function chip(Kind: Kind) {
	return defineTool({
		name: "chip",
		description: `Asks a camera's Raspberry Pi for its Hailo chip (${CAMERA_FROM}): its device, firmware, users and memory.`,
		parameters: obj({ camera: CameraId }),
		structuredOutputSchema: Chip,
		execute: async ({ camera }, _api, context) =>
			answered(await chord(async (ctx) => (await getThingWith(Kind, camera, "read", ctx)).chip({}, ctx), context)),
	});
}
