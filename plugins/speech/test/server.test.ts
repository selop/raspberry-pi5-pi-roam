// Who may press Talk, on a real server: reading what was said is one thing, opening a microphone in a room another.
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
import { PipelineKind } from "../contract.ts";

const plugins = ["../", "../../raspi/"].map((each) => fileURLToPath(new URL(each, import.meta.url)));
let t: TestServer;
let folder: string;
afterEach(async () => {
	await t?.close(context);
	await removeFake(folder);
});

it("lets a Participant see the pipeline and only an Editor make it listen", async () => {
	folder = await fakeSsh({ answers: { TALKS: "" } });
	t = await testServer({ plugins }, context);
	const by = { kind: "person", person: (await machineOwner(t, context)).person } as const;
	const { workspace, thing } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const { thing: pi } = await makeThing(
			things,
			PiKind,
			{ workspace, name: "Pi", input: { host: "pi@raspi" }, by },
			ctx,
		);
		return {
			workspace,
			...(await makeThing(things, PipelineKind, { workspace, name: "Pipeline", input: { pi }, by }, ctx)),
		};
	}, context);
	const vera = await person(t, { name: "Vera" }, context);
	for (const role of ["participant", "editor"] as const) {
		const party = { kind: "person", person: vera.person } as const;
		await (await thingsStore(t.host, context)).setRole({ workspace, thing, party, role, source: by, by }, context);
		const client = await t.client(vera, context);
		await client.root(async (ctx) => {
			const pipeline = await ctx.get(PipelineKind.contract, { workspace, thing });
			await until(pipeline.now!, ({ ready }) => ready, within("the pipeline", ctx));
			assert.equal(pipeline.talk !== undefined, role === "editor", role);
		}, context);
	}
});
