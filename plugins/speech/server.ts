// The pipeline on the server. While someone looks, `Talk` reads the assistant's last records from the Raspberry Pi's journal
// and follows the new ones, over the monitor's one connection (`PiLink`); nothing is stored, and nothing runs while nobody
// looks.
import {
	arr,
	callerKeyOf,
	defineFacet,
	forbidden,
	invalid,
	nul,
	reportError,
	union,
	untilAborted,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { callerOf, thingServer } from "@earendil-works/pi-roam/v1/server";
import { PiLink } from "../raspi/contract.server.ts";
import { type LogLine, PiId } from "../raspi/contract.ts";
import { readsLog } from "../raspi/reads-log.ts";
import { PipelineId, PipelineKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { speechPlugin } from "./plugin.ts";
import { NOBODY, pressCommand } from "./press.ts";
import { RECORDS_MAX, recordOf, TALKS, type TalksRecord, turnsOf, withRecords } from "./records.ts";
import { Now, Turn } from "./schema.ts";

/** A turn that said nothing for this long is over, though nobody said so: its program stopped. */
const SILENT_MS = 60_000;

/** Which Raspberry Pi each pipeline is on, set as it is made. */
const OnPi = speechPlugin.thingValue(PipelineKind, "pi", { version: 1, schema: union([PiId, nul()]), empty: null });

const Talk = speechPlugin.local("talk", {
	version: 1,
	params: { pipeline: PipelineId },
	members: { now: whileFollowed(Now), past: whileFollowed(arr(Turn)) },
});

const notThePi = () =>
	forbidden("speech: that Raspberry Pi's log is not the caller's to read", {
		message: messages.message("notThePi"),
	});

export default defineFacet((host) => {
	host.serve(Talk, ({ pipeline }, self) => {
		const on = OnPi.at(self, pipeline);
		const now = self.writable<Now>({ pi: null, ready: false, online: false, live: false, turn: null });
		const past = self.writable<readonly Turn[]>([]);
		self.onLive(async (ctx) => {
			const pi = on.value.value;
			if (pi === null) return;
			now.set({ ...now.value, pi });
			const link = await ctx.get(PiLink, { pi });
			let records: readonly TalksRecord[] = [];
			let shown = "";
			let silent: ReturnType<typeof setTimeout> | undefined;
			const take = (lines: readonly LogLine[]) => {
				const before = records;
				records = withRecords(
					records,
					lines.flatMap((line) => recordOf(line) ?? []),
				);
				if (records === before) return;
				const [turn = null, ...earlier] = turnsOf(records);
				// They change only as a turn becomes one of them, and loudness comes several times a second.
				const known = earlier.map(({ start, last }) => `${start} ${last}`).join();
				if (known !== shown) past.set(earlier);
				shown = known;
				// By the Raspberry Pi's clock alone, this machine's may differ. A sample comes every 5 s.
				const left = turn === null ? 0 : SILENT_MS - Math.max(link.clock.value - turn.last, 0);
				const live = link.online.value && turn !== null && turn.end === null && left > 0;
				now.set({ ...now.value, turn, live });
				clearTimeout(silent);
				if (live) silent = setTimeout(() => now.set({ ...now.value, live: false }), left);
			};
			await link.line.on(({ value: line }) => take([line]), ctx);
			/** Reads what the journal has, at the start and after each reconnect: nothing said meanwhile is missed. */
			const read = async () => {
				const online = link.online.value;
				now.set({ ...now.value, online, ...(online ? {} : { live: false }) });
				if (!online) return;
				try {
					take((await link.history({ prefix: TALKS, limit: RECORDS_MAX }, ctx)).lines);
				} catch (error) {
					if (ctx.abortSignal?.aborted !== true) reportError("speech: the journal was not read", error, ctx);
				}
			};
			const followed = await link.online.watch(ctx);
			try {
				followed.start(read);
				await read();
				now.set({ ...now.value, ready: true });
				await untilAborted(ctx);
			} finally {
				clearTimeout(silent);
				await followed.stop();
			}
		});
		return {
			now: self.derive([now], ([value]) => value),
			past: self.derive([past], ([value]) => [...value]),
		};
	});

	thingServer(host, PipelineKind, {
		values: [OnPi],
		implement: ({ thing: pipeline, self }) => {
			const on = OnPi.at(self, pipeline);
			return {
				now: () => self.get(Talk, { pipeline }).now,
				past: () => self.get(Talk, { pipeline }).past,
				talk: async ({ on: listen }, ctx) => {
					const pi = on.value.value;
					if (pi === null) throw notThePi();
					const link = await ctx.get(PiLink, { pi });
					if ((await link.run({ command: pressCommand(listen) }, ctx)).stdout.includes(NOBODY))
						throw invalid("args", "speech: notListening", { message: messages.message("notListening") });
					return {};
				},
			};
		},
		making: async ({ thing: pipeline, workspace, input: { pi }, by }, ctx) => {
			const caller = callerOf(by);
			if (
				caller.kind !== "server" &&
				!(await readsLog(ctx, { workspace, thing: pi, callerKey: callerKeyOf(caller) }))
			)
				throw notThePi();
			await OnPi.start(pipeline, pi, ctx);
		},
	});
});
