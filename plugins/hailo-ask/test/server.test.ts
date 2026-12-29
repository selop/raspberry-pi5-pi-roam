// Who may ask, on a real server: reading the answers is one thing, deciding what the camera looks for another.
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
import { CameraKind } from "../contract.ts";

const plugins = ["../", "../../raspi/"].map((each) => fileURLToPath(new URL(each, import.meta.url)));
let t: TestServer;
let folder: string;
afterEach(async () => {
	await t?.close(context);
	await removeFake(folder);
});

it("lets a Participant read the answers and only an Editor ask", async () => {
	folder = await fakeSsh({ answers: { SEES: "" } });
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
			...(await makeThing(things, CameraKind, { workspace, name: "Ask", input: { pi }, by }, ctx)),
		};
	}, context);
	const vera = await person(t, { name: "Vera" }, context);
	for (const role of ["participant", "editor"] as const) {
		const party = { kind: "person", person: vera.person } as const;
		await (await thingsStore(t.host, context)).setRole({ workspace, thing, party, role, source: by, by }, context);
		const client = await t.client(vera, context);
		await client.root(async (ctx) => {
			const camera = await ctx.get(CameraKind.contract, { workspace, thing });
			await until(camera.asked!, ({ ready }) => ready, within("the answers", ctx));
			assert.equal(camera.ask !== undefined, role === "editor", role);
		}, context);
	}
});
