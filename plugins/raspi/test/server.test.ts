// A Pi watched by a real server through an `ssh` of the test's own: samples and log with nobody looking, settings that
// connect anew, restarts of watched services only, and who may do what.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	RequestInbox,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner as machineOwner,
	type PagePerson,
	person,
	refused,
	type TestServer,
	testServer,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type PiId, PiKind } from "../contract.ts";
import { fakeSsh, ranOn, removeFake, takeDown } from "./fake-ssh.node.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const APP = { name: "my-app", user: true };
const NGINX = { name: "nginx", user: false };

const OWNER = () => ({ kind: "person", person: owner.person }) as const;

let t: TestServer;
let folder: string;
let owner: PagePerson;
let root: WorkspaceId;
let pi: PiId;

beforeEach(async () => {
	folder = await fakeSsh();
	t = await testServer({ plugins: [ROOT] }, context);
	owner = await machineOwner(t, context);
	({ root, pi } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const input = { host: "pi@raspi", services: [APP, NGINX] };
		return {
			root: workspace,
			pi: (await makeThing(things, PiKind, { workspace, name: "Pi", input, by: OWNER() }, ctx)).thing,
		};
	}, context));
});
afterEach(async () => {
	await t?.close(context);
	await removeFake(folder);
});

async function as<T>(
	who: PagePerson,
	fn: (ref: Reference<typeof PiKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	const client = await t.client(who, context);
	return client.root(async (ctx) => fn(await ctx.get(PiKind.contract, { workspace: root, thing: pi }), ctx), context);
}

it("samples the Pi and follows its log", async () => {
	await as(owner, async (ref, ctx) => {
		const now = await until(ref.now!, ({ snapshot }) => snapshot?.cpu === 5.7, within("the second sample", ctx));
		assert.equal(now.status, "online");
		assert.equal((await until(ref.history!, (points) => points.length === 2, within("the history", ctx))).length, 2);
		assert.equal((await ref.readLog!({ limit: 5 }, ctx)).lines[0]!.text, "hello from the Pi");
	});
});

it("connects anew for another host, and says why it can't", async () => {
	await as(owner, async (ref, ctx) => {
		await until(ref.now!, ({ status }) => status === "online", within("the first host", ctx));
		await takeDown(folder);
		await ref.configure!({ host: "pi@other" }, ctx);
		const now = await until(ref.now!, ({ status }) => status === "offline", within("the drop", ctx));
		assert.match(now.error ?? "", /No route to host/);
		assert.equal(now.snapshot, null, "the other host's sample is gone");
		const { settings } = await ref.status!({}, ctx);
		assert.deepEqual(settings, { host: "pi@other", services: [APP, NGINX], hot: 75 });
	});
});

it("puts an alarm in the Inbox, and keeps it with the Pi", async () => {
	await as(owner, async (ref, ctx) => {
		// The first sample is 45 °C, the second 51.7 °C.
		await ref.configure!({ hot: 50 }, ctx);
		const [alarm] = await until(ref.alarms!, ({ length }) => length > 0, within("the alarm", ctx));
		assert.deepEqual([alarm!.kind, alarm!.detail, alarm!.cleared], ["hot", "51.7 °C", false]);
		const inbox = await ctx.get(RequestInbox, {});
		// Raised after the alarm is kept, and `count` is asked, not followed.
		while ((await inbox.count({}, ctx)) === 0) await setTimeout(20);
	});
});

it("restarts a watched service, passes on why one failed, and refuses any other", async () => {
	await as(owner, async (ref, ctx) => {
		await ref.restart!(APP, ctx);
		assert.match(await ranOn(folder), /-- pi@raspi systemctl --user restart 'my-app'\n$/);
		await assert.rejects(ref.restart!(NGINX, ctx), /a password is required/);
		await refused(ref.restart!({ name: "sshd", user: false }, ctx), "invalid", "notWatched");
	});
});

it("runs use cases, stopping only what was agreed to, and hands the chip back", async () => {
	await as(owner, async (ref, ctx) => {
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("a sample", ctx));
		await ref.runUseCases!({ tasks: ["pose"], stops: [{ name: "my-agent", user: true }] }, ctx);
		const ran = await ranOn(folder);
		assert.match(ran, /agreed='user my-agent'/);
		assert.match(ran, /'--task pose' >camera.env/);
		// Its results are read from its journal: now it is watched.
		const { settings } = await ref.status!({}, ctx);
		assert.deepEqual(settings?.services, [APP, NGINX, { name: "pi5-camera", user: true }]);
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("the next sample", ctx));
		await ref.runUseCases!({ tasks: [], stops: [] }, ctx);
		assert.match(await ranOn(folder), /stop pi5-camera 9>&- && back stood-aside\n/);
	});
});

it("turns no use case on when the camera program can't be watched too, and drops no service for it", async () => {
	await as(owner, async (ref, ctx) => {
		const services = Array.from({ length: 20 }, (_, n) => ({ name: `app-${n}`, user: true }));
		await ref.configure!({ services }, ctx);
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("a sample", ctx));
		await refused(ref.runUseCases!({ tasks: ["pose"], stops: [] }, ctx), "invalid", "servicesFull");
		assert.equal(await ranOn(folder), "", "nothing was switched");
		assert.deepEqual((await ref.status!({}, ctx)).settings?.services, services);
	});
});

it("turns one of several use cases off also where the camera program has no room to be watched", async () => {
	await as(owner, async (ref, ctx) => {
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("a sample", ctx));
		// Only the connection with the new settings tells of a program that runs.
		const stream = join(folder, "stream");
		const sample = await readFile(stream, "utf8");
		await writeFile(
			stream,
			sample.replaceAll("program inactive --task detection", "program active --task pose,depth"),
		);
		const services = Array.from({ length: 20 }, (_, n) => ({ name: `app-${n}`, user: true }));
		await ref.configure!({ services }, ctx);
		await until(ref.now!, ({ snapshot }) => snapshot?.program?.active === "active", within("a sample", ctx));
		await ref.runUseCases!({ tasks: ["depth"], stops: [] }, ctx);
		assert.match(await ranOn(folder), /'--task depth' >camera.env/);
		assert.deepEqual((await ref.status!({}, ctx)).settings?.services, services);
		await refused(ref.runUseCases!({ tasks: ["depth", "detection"], stops: [] }, ctx), "invalid", "servicesFull");
	});
});

it("keeps settings changed while a use case is turned on", async () => {
	await as(owner, async (ref, ctx) => {
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("a sample", ctx));
		const ssh = join(folder, "ssh");
		const fake = await readFile(ssh, "utf8");
		// The command ends once the test says so.
		await writeFile(ssh, `${fake}while [ ! -e "$here/go" ]; do sleep 0.05; done\n`);
		const switched = ref.runUseCases!({ tasks: ["pose"], stops: [] }, ctx);
		while (!(await ranOn(folder)).includes("--task pose")) await setTimeout(20);
		await ref.configure!({ hot: 60 }, ctx);
		await writeFile(join(folder, "go"), "");
		await switched;
		const { settings } = await ref.status!({}, ctx);
		assert.deepEqual(settings, {
			host: "pi@raspi",
			services: [APP, NGINX, { name: "pi5-camera", user: true }],
			hot: 60,
		});
	});
});

it("says that a use case is on but unwatched when the list filled up meanwhile", async () => {
	await as(owner, async (ref, ctx) => {
		await until(ref.now!, ({ snapshot }) => snapshot !== null, within("a sample", ctx));
		const ssh = join(folder, "ssh");
		const fake = await readFile(ssh, "utf8");
		// The command ends once the test says so.
		await writeFile(ssh, `${fake}while [ ! -e "$here/go" ]; do sleep 0.05; done\n`);
		const switched = ref.runUseCases!({ tasks: ["pose"], stops: [] }, ctx);
		while (!(await ranOn(folder)).includes("--task pose")) await setTimeout(20);
		const services = Array.from({ length: 20 }, (_, n) => ({ name: `app-${n}`, user: true }));
		await ref.configure!({ services }, ctx);
		await writeFile(join(folder, "go"), "");
		await refused(switched, "invalid", "onUnwatched");
		assert.deepEqual((await ref.status!({}, ctx)).settings?.services, services);
	});
});

it("gives a Viewer the numbers without the log, and an Editor without the machine no say", async () => {
	const vera = await person(t, { name: "Vera" }, context);
	const role = async (rung: "viewer" | "editor") =>
		(await thingsStore(t.host, context)).setRole(
			{
				workspace: root,
				thing: pi,
				party: { kind: "person", person: vera.person },
				role: rung,
				source: OWNER(),
				by: OWNER(),
			},
			context,
		);
	await role("viewer");
	await as(vera, async (ref, ctx) => {
		await until(ref.now!, ({ status }) => status === "online", within("the status", ctx));
		assert.deepEqual(
			[ref.log, ref.readLog, ref.restart, ref.configure, ref.runUseCases],
			[undefined, undefined, undefined, undefined, undefined],
		);
	});
	await role("editor");
	await as(vera, async (ref, ctx) => {
		await refused(ref.restart!(APP, ctx), "forbidden");
		await refused(ref.configure!({ host: "elsewhere" }, ctx), "forbidden");
		await refused(ref.runUseCases!({ tasks: [], stops: [] }, ctx), "forbidden");
	});
	assert.equal(await ranOn(folder), "");
});
