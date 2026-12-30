// What the probe prints, read into a sample; the log kept once and in order; the settings as typed; the script itself.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import type { LogLine } from "../contract.ts";
import { fieldsOf, settingsOf } from "../fields.ts";
import { logLine, parseBlock, withLine } from "../parse.ts";
import { historyCommand, probeScript } from "../probe.ts";
import { recordOf, SEES } from "../sight/records.ts";
import { FIRST, lines, SECOND } from "./sample.ts";

describe("a sample", () => {
	it("reads every value", () => {
		const { snapshot } = parseBlock(FIRST);
		assert.deepEqual(snapshot, {
			at: 1797697239000,
			host: "raspi",
			model: "Raspberry Pi 5 Model B Rev 1.1",
			uptime: 1339.58,
			load: 1.37,
			cpu: null,
			memory: { total: 8256432 * 1024, used: (8256432 - 7269904) * 1024 },
			temperature: 45,
			throttled: { now: [], past: [] },
			disk: { size: 62239682560, used: 18944454656 },
			fan: 2489,
			voltage: 5.08,
			supply: 5,
			cameras: [{ name: "imx708", size: "4608 × 2592" }],
			hat: "Raspberry Pi AI HAT+ 2",
			hailo: true,
			chip: { load: 8.7, memory: { total: 7395212 * 1024, used: 4632576 * 1024 }, temperature: 47.1 },
			network: { name: "wlan0", down: 5120, up: 830, signal: -52 },
			microphones: [{ name: "USB PnP Sound Device", live: true }],
			displays: [{ name: "DSI-2", size: "800 × 480", on: true, touch: true }],
			cameraUsers: ["camera.py"],
			program: { active: "inactive", options: "--task detection", tasks: ["detection"], pretend: false },
			holders: [{ unit: { name: "my-agent", user: true }, command: "agent.py" }],
			aside: [],
			processes: [],
			services: [
				{ name: "my-app", user: true, active: "active", since: 1797696145000, restarts: 0 },
				{ name: "nginx", user: false, active: "not-found", since: null, restarts: 0 },
			],
		});
	});

	it("measures CPU against the sample before, and keeps a process's name whole", () => {
		const { snapshot } = parseBlock(SECOND, parseBlock(FIRST).cpu);
		assert.equal(snapshot.cpu, 5.7);
		assert.deepEqual(snapshot.processes[0], { pid: 812, cpu: 41.3, command: "my app (x)" });
	});

	it("reads throttling now and since boot, and null for what a Pi doesn't tell", () => {
		const at = (over: Record<string, string>) => parseBlock({ at: 1, lines: lines(over) }).snapshot;
		assert.deepEqual(at({ throttled: "throttled=0x50005" }).throttled, {
			now: ["under-voltage", "throttled"],
			past: ["under-voltage", "throttled"],
		});
		const old = at({ throttled: "", volt: "", fan: "", temp: "", supply: "" });
		assert.deepEqual(
			[old.throttled, old.voltage, old.fan, old.temperature, old.supply],
			[null, null, null, null, null],
		);
	});
});

it("tells what the chip and the network don't say", () => {
	const at = (...only: string[]) => parseBlock({ at: 1, lines: only }).snapshot;
	assert.deepEqual([at().chip, at("chip ").chip, at("chip 1 2").chip], [null, null, null]);
	assert.deepEqual(at("net eth0 - - -").network, { name: "eth0", down: null, up: null, signal: null });
	assert.equal(at().network, null);
});

it("reads who holds the chip and who stood aside for it", () => {
	const { program, holders, aside } = parseBlock({
		at: 1,
		lines: [
			"program active --task pose,depth --pretend",
			"holder user - python3 try.py",
			"aside system see",
			"aside user $(x)",
		],
	}).snapshot;
	assert.deepEqual([program?.tasks, program?.pretend], [["pose", "depth"], true]);
	assert.deepEqual(holders, [{ unit: null, command: "try.py" }]);
	assert.deepEqual(aside, [{ name: "see", user: false }]);
});

it("tells no HAT and no Hailo chip from not knowing", () => {
	const at = (...only: string[]) => {
		const { hat, hailo } = parseBlock({ at: 1, lines: only }).snapshot;
		return [hat, hailo];
	};
	assert.deepEqual(at(), [null, null]);
	assert.deepEqual(at("hat ", "hailo no"), [null, false]);
	assert.deepEqual(at("hat Sense HAT", "hailo no"), ["Sense HAT", false]);
});

it("tells no microphone from no sound at all", () => {
	const microphones = (...only: string[]) => parseBlock({ at: 1, lines: only }).snapshot.microphones;
	assert.deepEqual([microphones(), microphones("microphones yes")], [null, []]);
	const quiet = microphones("microphones yes", "microphone quiet Yeti Nano");
	assert.deepEqual(quiet, [{ name: "Yeti Nano", live: false }]);
});

it("tells no screen from a system that lists none, and a dark one from one that is on", () => {
	const displays = (...only: string[]) => parseBlock({ at: 1, lines: only }).snapshot.displays;
	assert.deepEqual([displays(), displays("displays yes")], [null, []]);
	assert.deepEqual(displays("displays yes", "display DSI-1 800x480 off touch", "display HDMI-A-1 - on plain"), [
		{ name: "DSI-1", size: "800 × 480", on: false, touch: true },
		{ name: "HDMI-A-1", size: null, on: true, touch: false },
	]);
});

it("tells no camera from no tool to look with", () => {
	const cameras = (...only: string[]) => parseBlock({ at: 1, lines: only }).snapshot.cameras;
	assert.deepEqual([cameras(), cameras("cameras yes")], [null, []]);
	const usb = "camera 1 : HD Pro Webcam C920 [1920x1080 MJPEG] (/base/usb-0:1:1.0-046d:082d)";
	assert.deepEqual(cameras("cameras yes", usb), [{ name: "HD Pro Webcam C920", size: "1920 × 1080" }]);
});

describe("the log", () => {
	it("reads text and byte messages, under the user's unit", () => {
		const line = logLine(
			'{"__REALTIME_TIMESTAMP":"1797696324156302","__CURSOR":"a","_SYSTEMD_USER_UNIT":"my-app.service","_SYSTEMD_UNIT":"user@1000.service","MESSAGE":[103,195,164,104]}',
		);
		assert.deepEqual(line, { at: 1797696324156, unit: "my-app", text: "gäh", cursor: "a" });
		assert.equal(logLine("-- No entries --"), undefined);
	});

	it("keeps a replayed line once, late ones in their place, and the newest at most", () => {
		const line = (at: number): LogLine => ({ at, unit: "u", text: "", cursor: String(at) });
		let log: readonly LogLine[] = [];
		for (const at of [1, 3, 2, 3, 4]) log = withLine(log, line(at), 3);
		assert.deepEqual(
			log.map(({ at }) => at),
			[2, 3, 4],
		);
	});
});

describe("the settings as typed", () => {
	it("round-trip", () => {
		const settings = {
			host: "pi@raspi",
			services: [
				{ name: "a", user: true },
				{ name: "b@1", user: false },
			],
			hot: 80,
		};
		assert.deepEqual(settingsOf(fieldsOf(settings)), { settings });
	});

	it("refuse a host ssh would read as an option, and a unit name with a quote", () => {
		const fields = { host: "pi@raspi", user: "", system: "", hot: "75" };
		for (const host of ["-oProxyCommand=x", "-l@host", "a b", "pi@-x", ""])
			assert.ok("problem" in settingsOf({ ...fields, host }), host);
		assert.ok("problem" in settingsOf({ ...fields, user: "a'b" }));
	});
});

it("the probe is a script sh accepts, with and without services", () => {
	for (const services of [
		[],
		[
			{ name: "my-app", user: true },
			{ name: "nginx", user: false },
		],
	])
		execFileSync("sh", ["-n"], { input: probeScript(services) });
	assert.doesNotMatch(probeScript([]), /journalctl/);
});

it("asks the journal for long messages whole, and reads a record of many outlines", () => {
	const services = [{ name: "pi5-camera", user: true }];
	for (const command of [probeScript(services), historyCommand(services, SEES, 10)])
		assert.match(command, /journalctl .*--all .*-o json/);
	const outline = Array.from({ length: 30 }, (_, at) => [0.123, at / 1000]);
	const things = Array.from({ length: 20 }, () => ({ label: "cup", score: 0.9, box: [0.1, 0.2, 0.3, 0.4], outline }));
	const text = `${SEES}${JSON.stringify({ src: "camera", t: 1, kind: "masks", things })}`;
	assert.ok(Buffer.byteLength(text) > 4096);
	const line = logLine(JSON.stringify({ __REALTIME_TIMESTAMP: "1797696324156302", __CURSOR: "a", MESSAGE: text }));
	const record = recordOf(line!);
	assert.ok(record?.kind === "result" && record.result.kind === "masks");
	assert.equal(record.result.things.length, 20);
});
