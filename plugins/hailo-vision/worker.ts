// The camera's tools for a session's agents: make one on a watched Raspberry Pi, and read what it sees and its chip.
import { agentTool, defineFacet, obj, opt, str, until, Workspace, WorkspaceId } from "@earendil-works/pi-roam/v1";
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
import { CameraId, CameraKind, Chip, SessionLimit, Sight } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, CameraKind, {
		description: "What a Raspberry Pi's camera recognises, as boxes and text, and its Hailo chip.",
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [make(here), read(), chip()],
	});
});

const INSTRUCTIONS =
	"A camera shows the records its program prints into the journal of a watched Raspberry Pi (`[SEES] {json}`; the " +
	"plugin's docs, `selop.hailo-vision`, have the format, for a program of your own). They say who and what is in a " +
	"person's room: read them only for what you were asked.";

/** Where a camera's id comes from, as the tools' descriptions say it. */
const CAMERA_FROM = `\`camera\` from ${agentTool(Workspace.name, "things")} or a make's answer`;

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Shows the camera of a watched Raspberry Pi (\`pi\` from ${agentTool(Workspace.name, "things")}, kind ` +
			`selop__raspi__pi), in your session or in a place (${WORKSPACE_FROM}). Answers \`{ camera }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }), pi: PiId }),
		structuredOutputSchema: obj({ camera: CameraId }),
		execute: async ({ workspace, name, pi }, _api, context) =>
			answered({
				camera: await chord(
					(ctx) => makeAsAgents(here, workspace, CameraKind, { name, input: { pi } }, ctx),
					context,
				),
			}),
	});
}

function read() {
	return defineTool({
		name: "read",
		description:
			`What a camera saw (${CAMERA_FROM}): the newest boxes and the last \`sessions\` sessions (3 when left out, the ` +
			"newest first) with their descriptions and what was said. Times are the Raspberry Pi's, in epoch ms.",
		parameters: obj({ camera: CameraId, sessions: SessionLimit }),
		structuredOutputSchema: Sight,
		execute: async ({ camera, sessions = 3 }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const { sight } = await getThingWith(CameraKind, camera, "read", ctx);
					const now = await until(sight, ({ ready }) => ready, ctx);
					return { ...now, sessions: now.sessions.slice(0, sessions) };
				}, context),
			),
	});
}

function chip() {
	return defineTool({
		name: "chip",
		description: `Asks a camera's Raspberry Pi for its Hailo chip (${CAMERA_FROM}): its device, firmware and users.`,
		parameters: obj({ camera: CameraId }),
		structuredOutputSchema: Chip,
		execute: async ({ camera }, _api, context) =>
			answered(
				await chord(async (ctx) => (await getThingWith(CameraKind, camera, "read", ctx)).chip({}, ctx), context),
			),
	});
}
