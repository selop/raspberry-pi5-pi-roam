// A store version 1 wrote, opened by today's code: its Raspberry Pi and alarms are all there. Version 1 is this plugin with
// its table's later versions cut off, in a folder of its own that becomes today's before the restart.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner as machineOwner, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { PiKind } from "../contract.ts";
import { fakeSsh, removeFake } from "./fake-ssh.node.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer | undefined;
let ssh: string;
let folder: string;
beforeEach(async () => {
	ssh = await fakeSsh();
	// Beside the plugins, so that it finds their packages.
	folder = await mkdtemp(join(ROOT, "../../.store-test-"));
});
afterEach(async () => {
	await t?.close(context);
	await removeFake(ssh);
	await rm(folder, { recursive: true, force: true });
});

it("opens version 1's store with its alarms", async () => {
	const plugin = join(folder, "raspi");
	await cp(ROOT, plugin, { recursive: true });
	const store = join(plugin, "store.ts");
	const today = await readFile(store, "utf8");
	const first = today.replace(/const Rows = evolveTable\([\s\S]*?\n\);/, "const Rows = RowsV1;");
	assert.notEqual(first, today, "the later versions were cut off");
	await writeFile(store, first);

	t = await testServer({ plugins: [plugin] }, context);
	const owner = await machineOwner(t, context);
	const { workspace, pi } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const root = await things.pi({}, ctx);
		const by = { kind: "person", person: owner.person } as const;
		const input = { host: "pi@raspi", hot: 50 };
		const made = await makeThing(things, PiKind, { workspace: root, name: "Pi", input, by }, ctx);
		return { workspace: root, pi: made.thing };
	}, context);
	const alarms = async () =>
		(await t!.client(owner, context)).root(async (ctx) => {
			const ref = await ctx.get(PiKind.contract, { workspace, thing: pi });
			return until(ref.alarms!, ({ length }) => length > 0, within("the alarm", ctx));
		}, context);
	const kept = await alarms();
	assert.equal(kept[0]!.kind, "hot");

	await writeFile(store, today);
	t = await t.restart(context);
	assert.deepEqual((await alarms()).at(-1), kept.at(-1));
});
