// A plugin's camera kind on the server. While someone looks, `CameraSight` reads the camera program's last records from the
// Raspberry Pi's journal and follows the new ones, over the monitor's one connection (`PiLink`); nothing
// runs while nobody looks. Stored is only up to when its history was deleted: the journal can't drop single lines.
import {
	callerKeyOf,
	type FacetHost,
	forbidden,
	nul,
	num,
	type PiRoamPrincipal,
	reportError,
	union,
	untilAborted,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { callerOf, thingServer } from "@earendil-works/pi-roam/v1/server";
import { PiLink } from "../contract.server.ts";
import { type LogLine, PiId } from "../contract.ts";
import { readsLog } from "../reads-log.ts";
import { CHIP_COMMAND, chipOf } from "./chip.ts";
import { CameraId, type SightPlugin } from "./define.ts";
import {
	foundInThisRun,
	type Glimpse,
	HAILO,
	isFor,
	latestOf,
	loadedOf,
	PREVIEW,
	previewOf,
	recordOf,
	recordsAfter,
	SEES,
	type SeesRecord,
	STILL,
	sessionsOf,
	type TakenPreview,
	withGlimpse,
	withPreviews,
	withRecords,
} from "./records.ts";
import { Sight, type UseCase } from "./schema.ts";

/** How many records are read back when someone starts looking. */
const BACK = 1000;
/** How many previews: they are big, and most are only good for a second. */
const PREVIEWS_BACK = 100;
/** A program that said something this recently is live: it is silent for some seconds while a vision model looks. */
const LIVE_MS = 10_000;

const NO_GLIMPSE: Glimpse = { newest: null, preview: null };

const NOTHING: Sight = {
	pi: null,
	ready: false,
	online: false,
	live: false,
	newest: null,
	preview: null,
	sessions: [],
	loaded: null,
};

/** Serves `plugin`'s cameras on `host`, each showing `use`. */
export function serveSight(
	host: FacetHost<PiRoamPrincipal>,
	{ maker, messages, Kind }: SightPlugin,
	use: UseCase,
): void {
	/** Which Raspberry Pi each camera is on, set as it is made. */
	const OnPi = maker.thingValue(Kind, "pi", { version: 1, schema: union([PiId, nul()]), empty: null });
	/** Up to when each camera's history was deleted, by the Raspberry Pi's clock. */
	const DeletedUntil = maker.thingValue(Kind, "deleted-until", { version: 1, schema: num(), empty: 0 });
	const CameraSight = maker.local("sight", {
		version: 1,
		params: { camera: CameraId },
		members: { sight: whileFollowed(Sight) },
	});
	const notThePi = () =>
		forbidden("hailo: that Raspberry Pi's log is not the caller's to read", {
			message: messages.message("notThePi"),
		});

	host.serve(CameraSight, ({ camera }, self) => {
		const on = OnPi.at(self, camera);
		const deleted = DeletedUntil.at(self, camera).value;
		const now = self.writable<Sight>(NOTHING);
		self.onLive(async (ctx) => {
			const pi = on.value.value;
			if (pi === null) return;
			now.set({ ...now.value, pi });
			const link = await ctx.get(PiLink, { pi });
			let records: readonly SeesRecord[] = [];
			let previews: readonly TakenPreview[] = [];
			let glimpse = NO_GLIMPSE;
			const history = () => sessionsOf(recordsAfter(records, deleted.value), previews);
			let quiet: ReturnType<typeof setTimeout> | undefined;
			const take = (lines: readonly LogLine[], live: boolean) => {
				const [before, shown] = [records, previews];
				records = withRecords(records, lines.flatMap((line) => recordOf(line) ?? []).filter(isFor(use)));
				previews = withPreviews(
					previews,
					lines.flatMap((line) => previewOf(line) ?? []),
					records,
				);
				const same = records === before && previews === shown;
				const loaded = lines.map(loadedOf).findLast((each) => each !== undefined);
				if (same && loaded === undefined) return;
				now.set({
					...now.value,
					...(loaded === undefined ? {} : { loaded }),
					...(same
						? {}
						: {
								...latestOf(records, previews, glimpse),
								sessions: history(),
							}),
					live: live || now.value.live,
				});
			};
			const stayLive = () => {
				if (!now.value.live) now.set({ ...now.value, live: true });
				clearTimeout(quiet);
				quiet = setTimeout(() => now.set({ ...now.value, live: false }), LIVE_MS);
			};
			await link.line.on(({ value: line }) => {
				const record = recordOf(line);
				// A reconnect replays old lines: only one just written is live. Both times are the Raspberry Pi's.
				const live =
					record?.kind === "result" &&
					isFor(use)(record) &&
					link.online.value &&
					!records.some(isReplayOf(record));
				// A new run starts with nothing seen.
				if (record?.kind === "start") glimpse = NO_GLIMPSE;
				take([line], live);
				// A program says only what changed: whatever else it says, what it found last in this run holds.
				const talks = line.text.startsWith(STILL) || record?.kind === "result" || record?.kind === "about";
				const still = talks && link.online.value && foundInThisRun(records);
				if (live || still) stayLive();
			}, ctx);
			// Many a second, between what the journal says: that starts and ends a view, and keeps what was seen.
			await link.glimpse.on(({ value: text }) => {
				if (!now.value.live) return;
				const before = glimpse;
				glimpse = withGlimpse(glimpse, text, use);
				if (glimpse !== before) now.set({ ...now.value, ...latestOf(records, previews, glimpse) });
			}, ctx);
			/** Reads what the journal has, at the start and after each reconnect: nothing said meanwhile is missed. */
			const read = async () => {
				const online = link.online.value;
				now.set({ ...now.value, online, ...(online ? {} : { live: false }) });
				if (!online) return;
				try {
					const [sees, still, hailo, shown] = await Promise.all([
						link.history({ prefix: SEES, limit: BACK }, ctx),
						link.history({ prefix: STILL, limit: 1 }, ctx),
						link.history({ prefix: HAILO, limit: 1 }, ctx),
						link.history({ prefix: PREVIEW, limit: PREVIEWS_BACK }, ctx),
					]);
					take([...sees.lines, ...hailo.lines, ...shown.lines], false);
					// By the Raspberry Pi's clock alone: this machine's may differ.
					const spoke = Math.max(sees.lines.at(-1)?.at ?? 0, still.lines.at(-1)?.at ?? 0);
					if (foundInThisRun(records) && link.clock.value - spoke < LIVE_MS) stayLive();
				} catch (error) {
					if (ctx.abortSignal?.aborted !== true) reportError("hailo: the journal was not read", error, ctx);
				}
			};
			const followed = await link.online.watch(ctx);
			const tidied = await deleted.watch(ctx);
			try {
				tidied.start(async () => now.set({ ...now.value, sessions: history() }));
				followed.start(read);
				await read();
				now.set({ ...now.value, ready: true });
				await untilAborted(ctx);
			} finally {
				clearTimeout(quiet);
				await Promise.all([followed.stop(), tidied.stop()]);
			}
		});
		return { sight: self.derive([now], ([value]) => value) };
	});

	thingServer(host, Kind, {
		values: [OnPi, DeletedUntil],
		implement: ({ thing: camera, self }) => {
			const on = OnPi.at(self, camera);
			const deleted = DeletedUntil.at(self, camera);
			return {
				sight: () => self.get(CameraSight, { camera }).sight,
				// Never back: of two people deleting at once, the later time counts.
				deleteHistory: ({ until }, ctx) => deleted.update((before) => Math.max(before, until), ctx),
				chip: async (_args, ctx) => {
					const pi = on.value.value;
					if (pi === null) throw notThePi();
					const { stdout } = await (await ctx.get(PiLink, { pi })).run({ command: CHIP_COMMAND }, ctx);
					return chipOf(stdout);
				},
			};
		},
		making: async ({ thing: camera, workspace, input: { pi }, by }, ctx) => {
			const caller = callerOf(by);
			if (
				caller.kind !== "server" &&
				!(await readsLog(ctx, { workspace, thing: pi, callerKey: callerKeyOf(caller) }))
			)
				throw notThePi();
			await OnPi.start(camera, pi, ctx);
		},
	});
}

/** Whether `record` is one already seen, by the journal's cursor. */
const isReplayOf =
	({ cursor }: SeesRecord) =>
	(each: SeesRecord) =>
		each.cursor === cursor;
