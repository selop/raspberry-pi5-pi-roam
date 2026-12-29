// The camera kind on the server. While someone looks, `Answers` reads the answers from the Raspberry Pi's journal and follows the
// new ones over the monitor's connection (`PiLink`); nothing is stored here. A question goes to the camera program's own socket
// there, and its answer is the journal line with the question's id.
import {
	callerKeyOf,
	defineFacet,
	forbidden,
	invalid,
	nul,
	reportError,
	union,
	untilAborted,
	uuidv7,
	whileFollowed,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerOf, thingServer } from "@earendil-works/pi-roam/v1/server";
import { PiLink } from "../raspi/contract.server.ts";
import { PiId } from "../raspi/contract.ts";
import { readsLog } from "../raspi/reads-log.ts";
import { SEES } from "../raspi/sight/records.ts";
import { answerOf, askCommand, NOBODY, type Seen, withLines } from "./answers.ts";
import { type Answer, Asked, CameraId, CameraKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";

/** Which Raspberry Pi each camera is on, set as it is made. */
const OnPi = askPlugin.thingValue(CameraKind, "pi", { version: 1, schema: union([PiId, nul()]), empty: null });

const Answers = askPlugin.local("answers", {
	version: 1,
	params: { camera: CameraId },
	members: { asked: whileFollowed(Asked) },
});

/** How many answers and results are read back when someone starts looking. */
const BACK = { answers: 200, results: 500 };
/** What an answer's line starts with, as `camera.py` writes it. */
const ANSWER = `${SEES}{"kind":"answer"`;
/** A question waits for the words before it, then for its own: some seconds each. */
const WAIT_MS = 60_000;

const NOTHING: Asked = { pi: null, ready: false, online: false, answers: [] };

const notThePi = () =>
	forbidden("hailo-ask: that Raspberry Pi's log is not the caller's to read", {
		message: messages.message("notThePi"),
	});

const refuse = (why: "notListening" | "noAnswer") =>
	invalid("args", `hailo-ask: ${why}`, { message: messages.message(why) });

export default defineFacet((host) => {
	host.serve(Answers, ({ camera }, self) => {
		const on = OnPi.at(self, camera);
		const now = self.writable<Asked>(NOTHING);
		self.onLive(async (ctx) => {
			const pi = on.value.value;
			if (pi === null) return;
			now.set({ ...now.value, pi });
			const link = await ctx.get(PiLink, { pi });
			let known: { readonly seen: Seen; readonly answers: readonly Answer[] } = { seen: new Map(), answers: [] };
			const take = (lines: Parameters<typeof withLines>[1]) => {
				const before = known.answers;
				known = withLines(known, lines);
				if (known.answers !== before) now.set({ ...now.value, answers: [...known.answers] });
			};
			await link.line.on(({ value: line }) => take([line]), ctx);
			const read = async () => {
				const online = link.online.value;
				now.set({ ...now.value, online });
				if (!online) return;
				try {
					// The answers by themselves: a day of results would push them out. The results for what was seen in the newest.
					const [results, answers] = await Promise.all([
						link.history({ prefix: SEES, limit: BACK.results }, ctx),
						link.history({ prefix: ANSWER, limit: BACK.answers }, ctx),
					]);
					take([...results.lines, ...answers.lines]);
				} catch (error) {
					if (ctx.abortSignal?.aborted !== true) reportError("hailo-ask: the journal was not read", error, ctx);
				}
			};
			const followed = await link.online.watch(ctx);
			try {
				followed.start(read);
				await read();
				now.set({ ...now.value, ready: true });
				await untilAborted(ctx);
			} finally {
				await followed.stop();
			}
		});
		return { asked: self.derive([now], ([value]) => value) };
	});

	thingServer(host, CameraKind, {
		values: [OnPi],
		implement: ({ thing: camera, self }) => {
			const on = OnPi.at(self, camera);
			return {
				asked: () => self.get(Answers, { camera }).asked,
				ask: async ({ question }, ctx) => {
					const pi = on.value.value;
					if (pi === null) throw notThePi();
					const link = await ctx.get(PiLink, { pi });
					const ask = uuidv7();
					const given = Promise.withResolvers<Answer>();
					const over = new AbortController();
					const waiting = withAbortSignal(AbortSignal.any([over.signal, AbortSignal.timeout(WAIT_MS)]), ctx);
					let known: { readonly seen: Seen; readonly answers: readonly Answer[] } = {
						seen: new Map(),
						answers: [],
					};
					try {
						// Listening before it is asked: the answer can't slip by.
						await link.line.on(({ value: line }) => {
							known = withLines(known, [line]);
							if (answerOf(line)?.ask === ask) given.resolve(known.answers.find((each) => each.ask === ask)!);
						}, waiting);
						const command = askCommand(ask, question.replace(/\s+/g, " ").trim());
						if ((await link.run({ command }, waiting)).stdout.includes(NOBODY)) throw refuse("notListening");
						return await Promise.race([
							given.promise,
							untilAborted(waiting).then(() => {
								ctx.abortSignal?.throwIfAborted();
								throw refuse("noAnswer");
							}),
						]);
					} finally {
						over.abort();
					}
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
});
