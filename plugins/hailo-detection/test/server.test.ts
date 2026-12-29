// Who may delete a camera's history, on a real server, and that it stays deleted though the journal still has it.
// roam-test: plugins plugins/raspi
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner as machineOwner,
	person,
	type TestServer,
	testServer,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { PiKind } from "../../raspi/contract.ts";
import { fakeSsh, removeFake } from "../../raspi/test/fake-ssh.node.ts";
import { journalLine } from "../../raspi/test/sample.ts";
import { lineOf, records } from "../../raspi/test/sight-sample.ts";
import { detection } from "../contract.ts";

const { Kind } = detection;
const plugins = ["../", "../../raspi/"].map((each) => fileURLToPath(new URL(each, import.meta.url)));
let t: TestServer;
let folder: string;
afterEach(async () => {
	await t?.close(context);
	await removeFake(folder);
});

it("lets only an Editor delete the history, for everyone and for good", async () => {
	const past = records(1797690000000).map((record) => journalLine(record.t as number, lineOf(record)));
	folder = await fakeSsh({ answers: { SEES: past.join("\n") } });
	t = await testServer({ plugins }, context);
	const by = { kind: "person", person: (await machineOwner(t, context)).person } as const;
	const { workspace, thing } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const watched = { host: "pi@raspi", services: [{ name: "my-app", user: true }] };
		const pi = await makeThing(things, PiKind, { workspace, name: "Pi", input: watched, by }, ctx);
		const input = { pi: pi.thing };
		return { workspace, ...(await makeThing(things, Kind, { workspace, name: "Camera", input, by }, ctx)) };
	}, context);
	const vera = await person(t, { name: "Vera" }, context);
	const as = async (role: "participant" | "editor", see: (sessions: number, camera: Camera) => Promise<void>) => {
		const party = { kind: "person", person: vera.person } as const;
		await (await thingsStore(t.host, context)).setRole({ workspace, thing, party, role, source: by, by }, context);
		const client = await t.client(vera, context);
		await client.root(async (ctx) => {
			const camera = await ctx.get(Kind.contract, { workspace, thing });
			const { sessions } = await until(camera.sight!, ({ newest }) => newest !== null, within("the journal", ctx));
			await see(sessions.length, {
				may: camera.deleteHistory !== undefined,
				remove: async () => {
					// Of two times the later one counts.
					for (const time of [sessions[0]!.last, 1]) await camera.deleteHistory!({ until: time }, ctx);
					await until(camera.sight!, (now) => now.sessions.length === 0, within("an empty history", ctx));
				},
			});
		}, context);
	};
	await as("participant", async (sessions, { may }) => assert.deepEqual([sessions, may], [2, false]));
	await as("editor", async (sessions, { may, remove }) => {
		assert.deepEqual([sessions, may], [2, true]);
		await remove();
	});
	// Someone who comes later has the journal read again.
	await as("participant", async (sessions) => assert.equal(sessions, 0));
});

type Camera = { readonly may: boolean; readonly remove: () => Promise<void> };
