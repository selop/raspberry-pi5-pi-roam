// The camera program's switch: how a use case stands, its options, and the script itself under a real sh, with a systemd,
// a chip and a clock of the test's own.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { HAND_BACK, optionsWith, PROGRAM, standingOf, startCommand, switchMs, tasksOf } from "../camera-program.ts";
import type { Snapshot } from "../contract.ts";

const AGENT = { name: "my-agent", user: true };
const SEE = { name: "see", user: false };
type Now = Pick<Snapshot, "program" | "holders" | "aside">;
const now = (over: Partial<Now> = {}): Now => ({
	program: { active: "inactive", options: "--task detection", tasks: ["detection"], pretend: false },
	holders: [{ unit: AGENT, command: "agent.py" }],
	aside: [],
	...over,
});

it("asks to stop who holds the chip, and says who gets it back", () => {
	const off = standingOf(now(), "pose");
	// What it ran last time is not what it runs now.
	assert.deepEqual([off.is, off.next, off.stops], ["off", ["pose"], [AGENT]]);
	const program = { active: "active", options: "", tasks: ["pose" as const], pretend: false };
	const running = now({ program, holders: [{ unit: PROGRAM, command: "camera.py" }], aside: [AGENT] });
	assert.deepEqual(standingOf(running, "depth"), {
		is: "off",
		next: ["pose", "depth"],
		stops: [],
		blocked: [],
		back: [],
	});
	const last = standingOf(running, "pose");
	assert.deepEqual([last.is, last.next, last.back], ["on", [], [AGENT]]);
	assert.deepEqual(standingOf(now({ holders: [{ unit: null, command: "try.py" }] }), "pose").blocked, ["try.py"]);
	assert.deepEqual(standingOf(now({ program: { ...program, active: "inactive", pretend: true } }), "pose").stops, []);
	assert.equal(standingOf(now({ program: null }), "pose").is, "absent");
});

it("puts the use cases into the options and leaves the others", () => {
	assert.equal(optionsWith("--task detection,pose --vlm /a/b.hef", ["depth"]), "--task depth --vlm /a/b.hef");
	assert.equal(optionsWith("--vlm /a/b.hef", ["pose", "depth"]), "--task pose,depth --vlm /a/b.hef");
	assert.equal(optionsWith("--vlm $(reboot)", ["pose"]), undefined);
	assert.deepEqual([tasksOf("--vlm x"), tasksOf("--task=pose,depth")], [["detection"], ["pose", "depth"]]);
});

it("waits for each service as long as systemd does", () => {
	assert.ok(switchMs(0) >= 98_000, "the camera program stops, and is watched");
	assert.ok(switchMs(2) >= 3 * 90_000 + 8_000, "two more that don't stop");
	assert.ok(switchMs(1) >= 90_000 + 120_000, "the assistant loads its models again");
});

let home: string;
beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "selop-switch-"));
	await mkdir(join(home, "bin"));
	await mkdir(join(home, "units"));
	await mkdir(join(home, "pi5-camera"));
	await writeFile(join(home, "pi5-camera/camera.env"), "CAMERA_OPTIONS=--task detection\n");
	await writeFile(join(home, "units/my-agent"), "active");
	await writeFile(join(home, "units/pi5-camera"), "inactive");
	const bin = {
		// `breaks` holds a unit that doesn't stay up; `stuck` one that doesn't stop.
		systemctl: `case $1 in --user | --system) shift ;; esac
[ "$1" = --quiet ] && shift
verb=$1; unit=$2
case $verb in
  show) cat "$HOME/units/$unit" ;;
  is-enabled) [ ! -e "$HOME/by-hand" ] ;;
  enable | disable)
    echo "$verb $unit" >>"$HOME/did"
    [ ! -e "$HOME/readonly" ] || exit 1 ;;
  start | restart)
    echo "$verb $unit" >>"$HOME/did"
    if [ "$(cat "$HOME/breaks" 2>/dev/null)" = "$unit" ]; then echo failed >"$HOME/units/$unit"; else echo active >"$HOME/units/$unit"; fi ;;
  stop)
    echo "stop $unit" >>"$HOME/did"
    [ "$(cat "$HOME/stuck" 2>/dev/null)" = "$unit" ] && exit 1
    echo inactive >"$HOME/units/$unit" ;;
esac`,
		sudo: 'shift; exec "$@"',
		fuser: 'grep -lx active "$HOME"/units/* | grep -v pi5-camera | xargs -n1 basename | sed "s/^/pid-/"',
		ps: `case $2 in comm=) echo python3 ;; args=) echo "/usr/bin/python3 $4.py" ;;
uunit=) case $4 in pid-see | pid-by-hand) echo - ;; *) echo "$\{4#pid-}.service" ;; esac ;;
unit=) case $4 in pid-see) echo see.service ;; *) echo user@1000.service ;; esac ;; esac`.replace("\\{", "{"),
		flock: "exit 0",
		journalctl: "echo '[SEES] {}'; echo 'no model file'",
		sleep: "exit 0",
	};
	for (const [name, script] of Object.entries(bin)) {
		await writeFile(join(home, "bin", name), `#!/bin/sh\n${script}\n`);
		await chmod(join(home, "bin", name), 0o755);
	}
});
afterEach(() => rm(home, { recursive: true, force: true }));

const run = (command: string): Promise<{ code: number; said: string }> =>
	new Promise((resolve) => {
		const env = { ...process.env, HOME: home, PATH: `${home}/bin:${process.env.PATH}` };
		execFile("sh", ["-c", command], { env }, (error, _stdout, stderr) =>
			resolve({ code: error === null ? 0 : Number(error.code), said: stderr.trim() }),
		);
	});
const text = (path: string) =>
	readFile(join(home, path), "utf8").then(
		(all) => all.trim(),
		() => "",
	);
const put = (path: string, what: string) => writeFile(join(home, path), what);

it("stops who holds the chip, runs the use cases, and starts it again at the end", async () => {
	assert.deepEqual(await run(startCommand("--task pose", [AGENT])), { code: 0, said: "" });
	assert.deepEqual([await text("units/my-agent"), await text("units/pi5-camera")], ["inactive", "active"]);
	assert.equal(await text("pi5-camera/camera.env"), "CAMERA_OPTIONS=--task pose");
	assert.equal(await text("pi5-camera/stood-aside"), "user my-agent");
	// Another use case more: nobody has to stop, and who stood aside is still known.
	assert.equal((await run(startCommand("--task pose,segmentation", []))).code, 0);
	assert.equal(await text("pi5-camera/stood-aside"), "user my-agent");
	assert.deepEqual(await run(HAND_BACK), { code: 0, said: "" });
	assert.deepEqual([await text("units/my-agent"), await text("units/pi5-camera")], ["active", "inactive"]);
	assert.equal(await text("pi5-camera/stood-aside"), "");
});

it("stays off at the next start once turned off, and leaves the chip then to who stood aside", async () => {
	await put("units/my-agent", "inactive\n");
	assert.equal((await run(startCommand("--task pose", []))).code, 0);
	assert.match(await text("did"), /enable pi5-camera$/, "nobody else wants the chip");
	assert.equal((await run(HAND_BACK)).code, 0);
	assert.match(await text("did"), /disable pi5-camera$/);
	assert.equal((await run(startCommand("--task pose", []))).code, 0);
	assert.match(await text("did"), /enable pi5-camera$/, "on again, it comes back again");
	assert.equal((await run(HAND_BACK)).code, 0);
	await put("did", "");
	await put("units/my-agent", "active\n");
	assert.equal((await run(startCommand("--task pose", [AGENT]))).code, 0);
	assert.match(await text("did"), /disable pi5-camera$/);
	await put("by-hand", "");
	assert.equal((await run(startCommand("--task pose,depth --pretend", []))).code, 0);
	assert.match(await text("did"), /enable pi5-camera$/, "who stood aside doesn't start by itself, or is gone");
});

it("touches nothing when somebody else holds the chip than was agreed to", async () => {
	await put("units/see", "active\n");
	assert.match((await run(startCommand("--task pose", [AGENT]))).said, /^see uses the chip or the camera now/);
	assert.equal(await text("did"), "");
	assert.equal((await run(startCommand("--task pose", [AGENT, SEE]))).code, 0);
	assert.deepEqual((await text("pi5-camera/stood-aside")).split("\n").sort(), ["system see", "user my-agent"]);
});

it("never stops a program that is no service", async () => {
	await put("units/by-hand", "active\n");
	assert.match((await run(startCommand("--task pose", [AGENT]))).said, /by-hand.py is no service/);
	assert.equal(await text("did"), "");
});

it("puts everything back when the program doesn't stay up, or somebody doesn't stop", async () => {
	await put("breaks", "pi5-camera");
	const failed = await run(startCommand("--task pose", [AGENT]));
	assert.deepEqual(failed, { code: 1, said: "the camera program stopped again: no model file" });
	const before = async () => {
		assert.equal(await text("units/my-agent"), "active");
		assert.equal(await text("pi5-camera/camera.env"), "CAMERA_OPTIONS=--task detection");
		assert.equal(await text("pi5-camera/stood-aside"), "");
	};
	await before();
	await put("breaks", "");
	await put("stuck", "my-agent");
	assert.match((await run(startCommand("--task pose", [AGENT]))).said, /my-agent didn't stop/);
	await before();
	await put("stuck", "");
	await put("readonly", "");
	assert.match((await run(startCommand("--task pose", [AGENT]))).said, /couldn't be changed \(disable pi5-camera\)$/);
	await before();
	assert.equal(await text("units/pi5-camera"), "inactive");
});

it("says what depth estimation lacks before it stops anybody", async () => {
	assert.match((await run(startCommand("--task depth", [AGENT]))).said, /model isn't there yet/);
	assert.equal(await text("did"), "");
});

it("needs nobody to stop for made-up results", async () => {
	assert.equal((await run(startCommand("--task pose --pretend", []))).code, 0);
	assert.equal(await text("units/my-agent"), "active");
});
