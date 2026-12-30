// When an alarm turns on and clears: the baseline, short drops and this machine's sleep, the temperature's margin, the
// half hour between two of a kind, and a restart someone planned.
import assert from "node:assert/strict";
import { it } from "node:test";
import { evaluate, type Fired, type Look, QUIET, WATCHING } from "../alarms.ts";
import type { Snapshot } from "../contract.ts";
import { parseBlock } from "../parse.ts";
import { lines } from "./sample.ts";

const T0 = 1_800_000_000_000;
const MIN = 60_000;

const snap = (over: Partial<Snapshot> = {}, restarts = 0, active = "active"): Snapshot => ({
	...parseBlock({ at: 1, lines: lines() }).snapshot,
	services: [{ name: "my-app", user: true, active, since: null, restarts }],
	...over,
});
const online = (at: number, snapshot = snap()): Look => ({
	at,
	status: "online",
	down: null,
	error: null,
	snapshot,
	hot: 75,
	restartedAt: null,
});
const away = (at: number, down: number): Look => ({
	...online(at),
	status: "offline",
	down,
	error: "Connection timed out",
	snapshot: null,
});
/** The looks from `from` to `to` while away since `down`: one every 30 s while this machine is awake. */
const looks = (from: number, to: number, down: number) =>
	Array.from({ length: Math.floor((to - from) / 30_000) + 1 }, (_, i) => away(from + i * 30_000, down));

function run(all: readonly Look[]): Fired[] {
	let watch = WATCHING;
	return all.flatMap((look) => {
		const step = evaluate(watch, look);
		watch = step.watch;
		return step.alarms;
	});
}
const kinds = (alarms: readonly Fired[]) =>
	alarms.map(({ at, kind, cleared }) => `${(at - T0) / MIN} ${cleared ? "-" : "+"}${kind}`);

it("the first sample is the baseline: what is wrong then is no news, nor is its end", () => {
	assert.deepEqual(run([online(T0, snap({ temperature: 80 }, 3)), online(T0 + MIN)]), []);
});

it("a service that is starting or stopping is no fault yet, and no end of one", () => {
	const seen = (at: number, active: string) => online(T0 + at * MIN, snap({}, 0, active));
	assert.deepEqual(run([seen(0, "active"), seen(1, "deactivating"), seen(2, "activating"), seen(3, "active")]), []);
	const failing = run([
		seen(0, "active"),
		seen(1, "failed"),
		seen(2, "activating"),
		seen(3, "failed"),
		seen(4, "active"),
	]);
	assert.deepEqual(kinds(failing), ["1 +service", "4 -service"]);
});

it("a service off on purpose is no news: the camera program, and who stood aside while it runs", () => {
	const camera = (active: string) => ({ name: "pi5-camera", user: true, active, since: null, restarts: 0 });
	const program = (active: string) => ({ active, options: "", tasks: [], pretend: false });
	const agent = { name: "my-app", user: true, active: "inactive", since: null, restarts: 0 };
	const aside = [{ name: "my-app", user: true }];
	const seen = (at: number, over: Partial<Snapshot>) => online(T0 + at * MIN, snap(over));
	const on = { services: [camera("active"), agent], program: program("active"), aside };
	assert.deepEqual(run([seen(0, { services: [camera("inactive")] }), seen(1, on)]), []);
	const gone = { services: [camera("inactive"), agent], program: program("inactive"), aside };
	assert.deepEqual(kinds(run([seen(0, on), seen(1, gone)])), ["1 +service"]);
	assert.deepEqual(kinds(run([seen(0, on), seen(1, { ...on, services: [camera("failed")] })])), ["1 +service"]);
});

it("a drop alarms after 10 minutes awake, once, and clears", () => {
	assert.deepEqual(run([online(T0), ...looks(T0 + MIN, T0 + 10 * MIN, T0 + MIN), online(T0 + 11 * MIN)]), []);
	const long = run([online(T0), ...looks(T0 + MIN, T0 + 20 * MIN, T0 + MIN), online(T0 + 21 * MIN)]);
	assert.deepEqual(kinds(long), ["11.5 +unreachable", "21 -unreachable"]);
	assert.equal(long[0]!.detail, "unreachable for 11 min (Connection timed out)");
});

it("this machine asleep is no outage", () => {
	const wakes = Array.from({ length: 100 }, (_, i) => away(T0 + (i + 1) * 3 * MIN, T0 + MIN));
	assert.deepEqual(run([online(T0), ...wakes]), []);
});

it("a Pi that is off from the start still alarms", () => {
	assert.deepEqual(kinds(run(looks(T0, T0 + 11 * MIN, T0))), ["10.5 +unreachable"]);
});

it("hot turns on at the limit, clears 3° below, and comes back only after half an hour", () => {
	const at = (minute: number, temperature: number) => online(T0 + minute * MIN, snap({ temperature }));
	const alarms = run([at(0, 60), at(1, 75), at(2, 73), at(3, 71), at(4, 76), at(5, 60), at(1 + QUIET / MIN, 77)]);
	assert.deepEqual(kinds(alarms), ["1 +hot", "3 -hot", "31 +hot"]);
});

it("a camera that was there and is gone alarms until it is back, once the Raspberry Pi has started", () => {
	const camera = { name: "imx708", size: null };
	const at = (minute: number, cameras: Snapshot["cameras"], uptime = 1000) =>
		online(T0 + minute * MIN, snap({ cameras, uptime }));
	const alarms = run([at(0, [camera, camera]), at(1, [], 20), at(3, [camera]), at(4, null), at(5, [camera, camera])]);
	assert.deepEqual(kinds(alarms), ["3 +camera", "5 -camera"]);
	assert.equal(alarms[0]!.detail, "imx708 (2) not found any more");
	assert.deepEqual(run([at(0, []), at(1, [])]), [], "one without a camera never does");
});

it("throttling and a weak supply are apart", () => {
	const throttled = { now: ["under-voltage", "throttled"], past: [] };
	const alarms = run([online(T0), online(T0 + MIN, snap({ throttled, voltage: 4.7 }))]);
	assert.deepEqual(
		alarms.map(({ kind, detail }) => [kind, detail]),
		[
			["throttled", "throttled"],
			["power", "under-voltage, supply at 4.7 V"],
		],
	);
});

it("a service that restarts or stops alarms; a restart from here is marked as planned", () => {
	const restarted = run([online(T0), online(T0 + MIN, snap({}, 1)), online(T0 + 2 * MIN, snap({}, 1))]);
	assert.deepEqual(kinds(restarted), ["1 +service", "2 -service"]);
	assert.deepEqual([restarted[0]!.detail, restarted[0]!.planned], ["my-app restarted by itself", false]);
	const stopped = online(T0 + MIN, snap({}, 0, "inactive"));
	assert.equal(run([online(T0), { ...stopped, restartedAt: T0 + 50_000 }])[0]!.planned, true);
	assert.equal(run([online(T0), stopped])[0]!.detail, "my-app is inactive");
});

it("another service that fails, or camera that goes, alarms while one is known to be wrong", () => {
	const service = (name: string, active: string) => ({ name, user: true, active, since: null, restarts: 0 });
	const seen = (at: number, notes: string, web: string) =>
		online(T0 + at * MIN, snap({ services: [service("notes", notes), service("web", web)] }));
	const told = (looks: readonly Look[]) => run(looks).map(({ at, detail }) => `${(at - T0) / MIN} ${detail}`);
	const off = [seen(0, "inactive", "active"), seen(1, "inactive", "failed"), seen(2, "inactive", "failed")];
	assert.deepEqual(told(off), ["1 web is failed"], "one that was off from the start hides nothing");
	const again = [...off, seen(3, "inactive", "active"), seen(40, "inactive", "failed"), seen(80, "active", "active")];
	assert.deepEqual(told(again), ["1 web is failed", "40 web is failed", "80 "]);
	const soon = [seen(0, "active", "active"), seen(1, "failed", "active"), seen(5, "failed", "failed")];
	assert.deepEqual(told([...soon, seen(31, "failed", "failed")]), ["1 notes is failed", "31 web is failed"]);
	const cameras = (at: number, ...names: string[]) =>
		online(T0 + at * MIN, snap({ cameras: names.map((name) => ({ name, size: null })), uptime: 1000 }));
	assert.deepEqual(told([cameras(0, "a", "b"), cameras(1, "b"), cameras(40)]), [
		"1 a not found any more",
		"40 b not found any more",
	]);
});
