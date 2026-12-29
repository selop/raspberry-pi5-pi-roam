// The watching itself. `PiMonitor { pi }` holds one Pi's connection, its samples and log (in memory) and its alarms;
// the keeper holds one for every stored Pi while the server runs, so alarms fire with no page open.
import {
	arr,
	type Ctx,
	contribute,
	event,
	type FacetHost,
	invalid,
	method,
	type PiRoamPrincipal,
	reportError,
	str,
	untilAborted,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { evaluate, type Look, WATCHING } from "./alarms.ts";
import { PiLink } from "./contract.server.ts";
import { AlarmRequest, HISTORY_MAX, LOG_MAX, LogLine, Now, PiId, Point, type Settings } from "./contract.ts";
import { messages } from "./messages.ts";
import { type Cpu, isRecord, logLine, parseBlock, withLine } from "./parse.ts";
import { raspiPlugin } from "./plugin.ts";
import { historyCommand, probeScript } from "./probe.ts";
import { follow, runFor } from "./ssh.ts";
import { PiStore } from "./store.ts";

/** How often the alarms look while the Pi is away; `alarms.ts` takes a gap over a minute for sleep. */
const LOOK_MS = 30_000;
/** The most characters of a line the log keeps. */
const LINE_MAX = 2_000;
/** Pis one server watches. */
const PIS_MAX = 100;

const CONNECTING: Now = { status: "connecting", down: null, error: null, snapshot: null };

export const PiMonitor = raspiPlugin.local("monitor", {
	version: 1,
	params: { pi: PiId },
	members: {
		now: Now,
		history: arr(Point),
		log: arr(LogLine),
		/** Every line of the journal as it arrives (`PiLink`'s). */
		line: event(LogLine),
		/** Every line of the camera program's live file (`PiLink`'s). */
		glimpse: event(str()),
		/** Says someone restarts a service from here, so its alarm is no news. */
		restarting: method(),
	},
});

export function serveMonitor(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PiMonitor, ({ pi }, self) => {
		const store = self.get(PiStore, {});
		const things = self.get(Things, {});
		const row = self.liveQuery(store.pis.one, { pi }, { first: 1 });
		const settings = self.derive([row], ([{ rows }]): Settings | null => rows[0]?.settings ?? null);
		const now = self.writable<Now>(CONNECTING);
		const history = self.writable<readonly Point[]>([]);
		const log = self.writable<readonly LogLine[]>([]);
		const lines = self.events<LogLine>();
		const glimpses = self.events<string>();
		let restartedAt: number | null = null;

		/** Watches with `current` until `ctx` ends. */
		const watch = async (current: Settings, ctx: Ctx<PiRoamPrincipal>) => {
			let cpu: Cpu | undefined;
			let watched = WATCHING;
			const look = (snapshot: Look["snapshot"]) => {
				const { status, down, error } = now.value;
				const at = Date.now();
				const step = evaluate(watched, { at, status, down, error, snapshot, hot: current.hot, restartedAt });
				watched = step.watch;
				if (step.alarms.length === 0) return;
				tell(step.alarms, current.host, ctx).catch((failure: unknown) => {
					if (ctx.abortSignal?.aborted !== true) reportError(`raspi: ${pi}: an alarm was not kept`, failure, ctx);
				});
			};
			const timer = setInterval(() => {
				if (now.value.status === "offline") look(null);
			}, LOOK_MS);
			const stopped = new AbortController();
			try {
				const following = follow(
					{
						host: current.host,
						script: probeScript(current.services),
						onBlock: (block) => {
							if (stopped.signal.aborted) return;
							const parsed = parseBlock(block, cpu);
							cpu = parsed.cpu;
							const { snapshot } = parsed;
							now.set({ status: "online", down: null, error: null, snapshot });
							const { total, used } = snapshot.memory;
							const memory = total === 0 ? 0 : Math.round((used / total) * 1000) / 10;
							const { cpu: busy, temperature, voltage, fan, throttled, cameraUsers, chip, network } = snapshot;
							const point: Point = {
								cpu: busy,
								memory,
								temperature,
								voltage,
								fan,
								throttled: throttled === null ? null : throttled.now.length > 0,
								camera: cameraUsers.length > 0,
								chipLoad: chip?.load ?? null,
								chipMemory:
									chip === null ? null : Math.round((chip.memory.used / chip.memory.total) * 1000) / 10,
								chipTemperature: chip?.temperature ?? null,
								network: network === null || network.down === null ? null : network.down + (network.up ?? 0),
							};
							history.set([...history.value, point].slice(-HISTORY_MAX));
							look(snapshot);
						},
						onLog: (json) => {
							const line = logLine(json);
							if (line === undefined || stopped.signal.aborted) return;
							lines.emit(line);
							if (isRecord(line)) return;
							log.set(withLine(log.value, { ...line, text: line.text.slice(0, LINE_MAX) }, LOG_MAX));
						},
						onLive: (line) => {
							if (!stopped.signal.aborted) glimpses.emit(line.slice(0, 16_000));
						},
						onDown: (error) => {
							cpu = undefined;
							now.set({ ...now.value, status: "offline", down: now.value.down ?? Date.now(), error });
							look(null);
						},
					},
					stopped.signal,
				);
				await untilAborted(ctx);
				stopped.abort();
				await following;
			} finally {
				stopped.abort();
				clearInterval(timer);
			}
		};

		/** Keeps alarms, and puts the ones that turned on and nobody planned in the Inbox. */
		const tell = async (alarms: ReturnType<typeof evaluate>["alarms"], host: string, ctx: Ctx<PiRoamPrincipal>) => {
			await store.addAlarms({ pi, alarms: alarms.map(({ planned: _, ...alarm }) => alarm) }, ctx);
			const workspace = row.value.rows[0]?.workspace;
			if (workspace === undefined) return;
			for (const { at, kind, detail, cleared, planned } of alarms) {
				if (cleared || planned) continue;
				await raiseAsServer(
					things,
					AlarmRequest,
					{
						workspace,
						input: { host, kind, detail },
						why: detail,
						by: { kind: "plugin", plugin: raspiPlugin.name },
						key: `${pi}:${kind}:${at}`,
					},
					ctx,
				);
			}
		};

		self.onLive(async (ctx) => {
			let running: { readonly cancel: () => void; readonly ended: Promise<void> } | undefined;
			let turn = Promise.resolve();
			const start = () => {
				running?.cancel();
				const before = running?.ended;
				const current = settings.value;
				const { context, cancel } = withCancel(ctx);
				const ended = (async () => {
					await before;
					if (current === null || context.abortSignal?.aborted === true) return;
					// Another host or other services: what was seen before isn't theirs.
					now.set(CONNECTING);
					history.set([]);
					log.set([]);
					await watch(current, context as Ctx<PiRoamPrincipal>);
				})().catch((error: unknown) => {
					if (context.abortSignal?.aborted !== true) reportError(`raspi: ${pi}: watching failed`, error, ctx);
				});
				running = { cancel, ended };
				turn = ended;
			};
			const followed = await settings.watch(ctx);
			try {
				followed.start(async () => start());
				start();
				await untilAborted(ctx);
			} finally {
				running?.cancel();
				await turn;
				await followed.stop();
			}
		});

		return {
			now: self.derive([now], ([value]) => value),
			history: self.derive([history], ([value]) => [...value]),
			log: self.derive([log], ([value]) => [...value]),
			line: lines,
			glimpse: glimpses,
			restarting: async () => {
				restartedAt = Date.now();
				return null;
			},
		};
	});

	host.serve(PiLink, ({ pi }, self) => {
		const store = self.get(PiStore, {});
		const monitor = self.get(PiMonitor, { pi });
		const row = self.liveQuery(store.pis.one, { pi }, { first: 1 });
		const settings = () => {
			const found = row.value.rows[0]?.settings;
			if (found === undefined)
				throw invalid("args", `raspi: no Pi ${pi}`, { message: messages.message("notConfigured") });
			return found;
		};
		return {
			online: self.derive([monitor.now], ([{ status }]) => status === "online"),
			clock: self.derive([monitor.now], ([{ snapshot }]) => snapshot?.at ?? 0),
			line: monitor.line,
			glimpse: monitor.glimpse,
			history: async ({ prefix, limit }, ctx) => {
				const { host, services } = settings();
				if (services.length === 0) return { lines: [] };
				const printed = await runFor(host, historyCommand(services, prefix, limit), ctx);
				// With a search journalctl prints the newest first: turned round, so that lines of one millisecond keep their order.
				const lines = printed.split("\n").flatMap((json) => logLine(json) ?? []);
				return { lines: lines.reverse().sort((a, b) => a.at - b.at) };
			},
			run: async ({ command }, ctx) => ({ stdout: await runFor(settings().host, command, ctx) }),
		};
	});

	contribute(host, raspiPlugin.id("keeper"), (self) => {
		const store = self.get(PiStore, {});
		const runtime = self.registry(ServerRuntime);
		const rows = self.liveQuery(store.pis.all, {}, { first: PIS_MAX });
		const pis = self.derive([rows], ([{ rows: all }]) => all.map(({ pi }) => pi));
		self.onLive(async (ctx) => {
			const held = new Map<PiId, () => void>();
			const hold = () => {
				for (const [pi, cancel] of held) {
					if (pis.value.includes(pi)) continue;
					cancel();
					held.delete(pi);
				}
				for (const pi of pis.value) {
					if (held.has(pi)) continue;
					const { context, cancel } = withCancel(ctx);
					held.set(pi, cancel);
					runtime.value.host
						.root(async (root) => {
							await root.get(PiMonitor, { pi });
							await untilAborted(root);
						}, context)
						.catch((error: unknown) => {
							if (context.abortSignal?.aborted !== true) reportError(`raspi: ${pi}: not watched`, error, ctx);
						});
				}
			};
			const followed = await pis.watch(ctx);
			try {
				followed.start(async () => hold());
				hold();
				await untilAborted(ctx);
			} finally {
				for (const cancel of held.values()) cancel();
				await followed.stop();
			}
		});
	});
}
