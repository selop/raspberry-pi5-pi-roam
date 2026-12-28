// The Pi's tools for a session's agents. Each opens the Pi for its call, as the agents, with the tick it needs.
import { agentTool, arr, defineFacet, int, obj, opt, str, Workspace, WorkspaceId } from "@earendil-works/pi-roam/v1";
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
import { Alarm, HostName, LOG_MAX, LogLine, Now, PiId, PiKind, ServiceName, Settings } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, PiKind, {
		description: "Raspberry Pis watched over SSH: health, services, alarms and logs; restart a service.",
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [make(here), read(), log(), configure(), restart()],
	});
});

const INSTRUCTIONS = [
	"Each Pi is sampled every 5 s; read answers the newest sample (times are epoch ms, sizes bytes, `null` what the Pi " +
		"doesn't tell). `now.status` offline keeps the last sample, so check it before you trust the numbers.",
	"A service's log may hold private words of whoever uses it: read it only to debug what you were asked about. A " +
		"restart interrupts whoever uses the service: ask first unless you were told to.",
].join("\n");

/** Where a Pi's id comes from, as the tools' descriptions say it. */
const PI_FROM = `\`pi\` from ${agentTool(Workspace.name, "things")} or a make's answer`;
const SERVICES = "`services` are systemd units `{ name, user }`, `user: true` for a `systemctl --user` one";

const settings = { services: opt(arr(ServiceName, { max: 20 })), hot: opt(int({ min: 40, max: 100 })) };

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Watches a Raspberry Pi, in your session or in a place (${WORKSPACE_FROM}). \`host\` is \`user@host\` or an SSH ` +
			`alias; this machine's own SSH keys must already sign in there. ${SERVICES}; \`hot\` is the alarm temperature in ` +
			`°C. Answers \`{ pi }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }), host: HostName, ...settings }),
		structuredOutputSchema: obj({ pi: PiId }),
		execute: async ({ workspace, name, ...input }, _api, context) =>
			answered({ pi: await chord((ctx) => makeAsAgents(here, workspace, PiKind, { name, input }, ctx), context) }),
	});
}

function read() {
	return defineTool({
		name: "read",
		description: `Reads a Pi (${PI_FROM}): its settings, connection, newest sample and alarms (the newest first).`,
		parameters: obj({ pi: PiId }),
		structuredOutputSchema: obj({ settings: opt(Settings), now: Now, alarms: arr(Alarm) }),
		execute: async ({ pi }, _api, context) => {
			const { settings, ...rest } = await chord(
				async (ctx) => (await getThingWith(PiKind, pi, "read", ctx)).status({}, ctx),
				context,
			);
			return answered(settings === null ? rest : { settings, ...rest });
		},
	});
}

function log() {
	return defineTool({
		name: "log",
		description: `The newest log lines of a Pi's watched services (${PI_FROM}), oldest first; \`limit\` 50 when left out.`,
		parameters: obj({ pi: PiId, limit: opt(int({ min: 1, max: LOG_MAX })) }),
		structuredOutputSchema: obj({ lines: arr(LogLine) }),
		execute: async ({ pi, limit = 50 }, _api, context) =>
			answered(
				await chord(async (ctx) => (await getThingWith(PiKind, pi, "logs", ctx)).readLog({ limit }, ctx), context),
			),
	});
}

function configure() {
	return defineTool({
		name: "configure",
		description: `Changes a Pi's settings (${PI_FROM}); what you leave out stays. ${SERVICES}, the whole list.`,
		parameters: obj({ pi: PiId, host: opt(HostName), ...settings }),
		structuredOutputSchema: obj({}),
		execute: async ({ pi, ...change }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(PiKind, pi, "manage", ctx)).configure(change, ctx), context);
			return answered({});
		},
	});
}

function restart() {
	return defineTool({
		name: "restart",
		description: `Restarts one watched service of a Pi (${PI_FROM}); a system unit needs sudo without a password there.`,
		parameters: obj({ pi: PiId, service: ServiceName }),
		structuredOutputSchema: obj({}),
		execute: async ({ pi, service }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(PiKind, pi, "manage", ctx)).restart(service, ctx), context);
			return answered({});
		},
	});
}
