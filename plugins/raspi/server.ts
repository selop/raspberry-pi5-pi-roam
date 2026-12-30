// The Pi kind on the server: its settings and alarms from the store, what it looks like now from its monitor. Reading is
// the ticks' to say; naming a host or restarting a service uses the server user's SSH keys, so each also needs what
// that takes on This device (Use for a person, Work for an agent).
import {
	type Caller,
	type Ctx,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type Reference,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerOf, OneThing, serveRequestTypes, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { checkMachine, machineAnswer } from "@earendil-works/pi-roam/v1/server/environments";
import { HAND_BACK, optionsWith, PROGRAM, sameUnit, startCommand, switchMs, tasksNow } from "./camera-program.ts";
import { AlarmRequest, HOT_DEFAULT, PiKind, SERVICES_MAX, type ServiceName } from "./contract.ts";
import { messages } from "./messages.ts";
import { PiMonitor, serveMonitor } from "./monitor.ts";
import { quoted } from "./probe.ts";
import { runFor } from "./ssh.ts";
import { PiStore, serveStore } from "./store.ts";

export default defineFacet((host, self) => {
	serveStore(host);
	serveMonitor(host);
	serveRequestTypes(self, [AlarmRequest]);
	thingServer(host, PiKind, {
		implement: ({ thing: pi, workspace, caller, self }) => {
			const store = self.get(PiStore, {});
			const monitor = self.get(PiMonitor, { pi });
			const things = self.get(Things, {});
			const row = self.liveQuery(store.pis.one, { pi }, { first: 1 });
			const settings = () => row.value.rows[0]?.settings ?? null;
			const alarms = () => row.value.rows[0]?.alarms ?? [];
			return {
				settings: () => self.derive([row], ([{ rows }]) => rows[0]?.settings ?? null),
				alarms: () => self.derive([row], ([{ rows }]) => rows[0]?.alarms ?? []),
				now: () => monitor.now,
				history: () => monitor.history,
				log: () => monitor.log,
				status: async () => ({ settings: settings(), now: monitor.now.value, alarms: alarms() }),
				readLog: async ({ limit }) => ({ lines: monitor.log.value.slice(-limit) }),
				configure: async (change, ctx) => {
					await mayConnect(things, workspace, caller, ctx);
					if (settings() === null) throw notConfigured();
					await store.changeSettings({ pi, change }, ctx);
					return null;
				},
				restart: async ({ name, user }, ctx) => {
					await mayConnect(things, workspace, caller, ctx);
					const current = settings();
					if (current === null) throw notConfigured();
					if (!current.services.some((each) => each.name === name && each.user === user))
						throw invalid("args", `raspi: ${name} is not watched`, {
							message: messages.message("notWatched", name),
						});
					await monitor.restarting(ctx);
					// A system unit needs sudo without a password; without it sudo says so.
					const command = user ? "systemctl --user restart" : "sudo -n systemctl restart";
					await runFor(current.host, `${command} ${quoted(name)}`, ctx);
					return null;
				},
				runUseCases: async ({ tasks, stops }, ctx) => {
					await mayConnect(things, workspace, caller, ctx);
					const current = settings();
					if (current === null) throw notConfigured();
					const program = monitor.now.value.snapshot?.program ?? null;
					const options = program === null ? undefined : optionsWith(program.options, tasks);
					if (options === undefined)
						throw invalid("args", "raspi: no camera program", { message: messages.message("noProgram") });
					// Turning one of several off needs no room among the watched services.
					const before = program === null ? [] : tasksNow(program);
					const adds = tasks.some((task) => !before.includes(task));
					// Before anything is switched.
					if (adds) withProgram(current.services, "servicesFull");
					await monitor.restarting(ctx);
					await runFor(
						current.host,
						tasks.length === 0 ? HAND_BACK : startCommand(options, stops),
						ctx,
						switchMs(tasks.length === 0 ? (monitor.now.value.snapshot?.aside.length ?? 0) : stops.length),
					);
					// What it finds is read from its journal, which only a watched service has here.
					const { services } = settings() ?? current;
					const watches = adds || (tasks.length > 0 && services.length < SERVICES_MAX);
					const watched = watches ? withProgram(services, "onUnwatched") : services;
					if (watched !== services) await store.changeSettings({ pi, change: { services: watched } }, ctx);
					return null;
				},
			};
		},
		making: async ({ thing: pi, workspace, input, by }, ctx) => {
			await mayConnect(await ctx.get(Things, {}), workspace, callerOf(by), ctx);
			const { host, services = [], hot = HOT_DEFAULT } = input;
			await (await ctx.get(PiStore, {})).add({ pi, workspace, settings: { host, services, hot } }, ctx);
		},
		deleted: async (pi, ctx) => {
			await (await ctx.get(PiStore, {})).drop({ pi }, ctx);
		},
	});
});

/** Refuses a caller who may not use This device: `ssh` runs there with its user's keys. */
async function mayConnect(
	things: Reference<typeof Things>,
	workspace: WorkspaceId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	if (caller.kind === "server") return;
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (device === "") throw forbidden("raspi: no machine", { message: messages.message("noMachine") });
	// This device's one thing implements the machine interface.
	checkMachine(device as MachineId, caller, await machineAnswer(things, workspace, device as MachineId, caller, ctx));
}

/** `services` with the camera program among them; without room for it, `full` says what that means now. */
function withProgram(services: ServiceName[], full: "servicesFull" | "onUnwatched"): ServiceName[] {
	if (services.some((each) => sameUnit(each, PROGRAM))) return services;
	if (services.length >= SERVICES_MAX)
		throw invalid("args", "raspi: too many services", { message: messages.message(full, SERVICES_MAX) });
	return [...services, PROGRAM];
}

function notConfigured() {
	return invalid("args", "raspi: no settings", { message: messages.message("notConfigured") });
}
