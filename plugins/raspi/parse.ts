// What the probe prints, as the shapes the contract declares. Pure.

import { checkValue } from "@earendil-works/pi-roam/v1";
import { tasksOf } from "./camera-program.ts";
import { type LogLine, type Service, ServiceName, type Snapshot, Task } from "./contract.ts";

/** One sample's lines, between `@@begin <epoch>` and `@@end`. */
export type Block = { readonly at: number; readonly lines: string[] };

/** The raw CPU counters of a sample, which the next one turns into a percentage. */
export type Cpu = { readonly busy: number; readonly total: number };

const THROTTLES: readonly (readonly [number, string])[] = [
	[0, "under-voltage"],
	[1, "frequency capped"],
	[2, "throttled"],
	[3, "soft temperature limit"],
];

/** `throttled=0x50005`: what holds now (bits 0 to 3) and what happened since boot (bits 16 to 19). */
function throttles(raw: string): Snapshot["throttled"] {
	const value = Number.parseInt(raw.replace(/^throttled=/, ""), 16);
	if (!Number.isFinite(value)) return null;
	const names = (shift: number) => THROTTLES.filter(([bit]) => value & (1 << (bit + shift))).map(([, name]) => name);
	return { now: names(0), past: names(16) };
}

/** `cpu  18055 4 9350 308410 32436 …`: idle and iowait are not busy. */
function counters(line: string): Cpu | undefined {
	const fields = line.trim().split(/\s+/).slice(1).map(Number);
	if (fields.length < 4 || fields.some((field) => !Number.isFinite(field))) return undefined;
	const total = fields.reduce((sum, field) => sum + field, 0);
	return { busy: total - fields[3]! - (fields[4] ?? 0), total };
}

const tenth = (value: number) => Math.round(value * 10) / 10;

function percent(before: Cpu | undefined, now: Cpu | undefined): number | null {
	if (before === undefined || now === undefined || now.total <= before.total) return null;
	return tenth(((now.busy - before.busy) / (now.total - before.total)) * 100);
}

/** `user my-app LoadState=loaded⇥ActiveState=active⇥…` */
function service(value: string): Service | undefined {
	const match = /^(user|system) (\S+) ?(.*)$/.exec(value);
	if (match === null) return undefined;
	const fields = new Map(
		match[3]!.split("\t").map((pair) => {
			const at = pair.indexOf("=");
			return [pair.slice(0, at), pair.slice(at + 1)];
		}),
	);
	const since = Number((fields.get("ActiveEnterTimestamp") ?? "").replace(/^@/, ""));
	const active = fields.get("ActiveState") ?? "unknown";
	return {
		name: match[2]!,
		user: match[1] === "user",
		active: fields.get("LoadState") === "not-found" ? "not-found" : active,
		since: active === "active" && since > 0 ? since * 1000 : null,
		restarts: Number(fields.get("NRestarts")) || 0,
	};
}

/** `user my-app` as a unit; `undefined` for `-`, or a name systemd doesn't have. */
function unitOf(scope: string | undefined, name = ""): ServiceName | undefined {
	const unit = { name, user: scope === "user" };
	return checkValue(ServiceName, unit) === undefined ? unit : undefined;
}

/** A program by its short name: the script for an interpreter's (`python see.py`), else the program itself. */
export function nameOf(args: string): string {
	const words = args.split(/\s+/);
	const program = words[0]!.split("/").at(-1)!;
	if (!/^(python|node|bash|sh)[\d.]*$/.test(program)) return program;
	const script = words.slice(1).find((word) => !word.startsWith("-"));
	return script?.split("/").at(-1) ?? program;
}

/** `0 : imx708 [4608x2592 10-bit RGGB] (/base/…)`, as the camera tool lists it. */
function camera(value: string): NonNullable<Snapshot["cameras"]>[number] | undefined {
	const match = /^\d+ : (.+?)(?: \[(\d+x\d+)[^\]]*\])?(?: \(.*\))?$/.exec(value);
	return match === null ? undefined : { name: match[1]!, size: match[2]?.replace("x", " × ") ?? null };
}

/** `8.5 4632576 7395212 47.1`: percent busy, KiB of its memory used and in all, °C. */
function chipOf(value: string): Snapshot["chip"] {
	const [load, used, total, temperature] = value.split(" ").map(Number);
	if (![load, used, total, temperature].every((each) => Number.isFinite(each)) || !(total! > 0)) return null;
	return {
		load: tenth(load!),
		memory: { total: total! * 1024, used: used! * 1024 },
		temperature: tenth(temperature!),
	};
}

/** `wlan0 5120 830 -52`: its name, bytes a second in and out, and the signal; `-` for what isn't known. */
function networkOf(value: string): Snapshot["network"] {
	const [name = "", ...rest] = value.split(" ");
	const [down = null, up = null, signal = null] = rest.map((each) => (/^-?\d+$/.test(each) ? Number(each) : null));
	return name === "" ? null : { name, down, up, signal };
}

/** A sample, its CPU measured against `before`, and its own counters for the next. */
export function parseBlock({ at, lines }: Block, before?: Cpu): { snapshot: Snapshot; cpu: Cpu | undefined } {
	const values = new Map<string, string>();
	const processes: Snapshot["processes"] = [];
	const services: Service[] = [];
	const cameras: NonNullable<Snapshot["cameras"]> = [];
	const microphones: NonNullable<Snapshot["microphones"]> = [];
	const displays: NonNullable<Snapshot["displays"]> = [];
	const users = new Set<string>();
	let program: Snapshot["program"] = null;
	const holders: Snapshot["holders"] = [];
	const aside: Snapshot["aside"] = [];
	for (const line of lines) {
		const space = line.indexOf(" ");
		const key = space < 0 ? line : line.slice(0, space);
		const value = space < 0 ? "" : line.slice(space + 1).trim();
		if (key === "proc") {
			const match = /^(\d+) ([\d.]+) (.*)$/.exec(value);
			if (match) processes.push({ pid: Number(match[1]), cpu: Number(match[2]), command: match[3]! });
		} else if (key === "unit") {
			const row = service(value);
			if (row) services.push(row);
		} else if (key === "camera") {
			const found = camera(value);
			if (found) cameras.push(found);
		} else if (key === "microphone") {
			const match = /^(live|quiet) (.+)$/.exec(value);
			if (match) microphones.push({ name: match[2]!, live: match[1] === "live" });
		} else if (key === "display") {
			const match = /^(\S+) (\S+) (on|off) (touch|plain)$/.exec(value);
			const size = /^(\d+)x(\d+)/.exec(match?.[2] ?? "");
			if (match)
				displays.push({
					name: match[1]!,
					size: size === null ? null : `${size[1]} × ${size[2]}`,
					on: match[3] === "on",
					touch: match[4] === "touch",
				});
		} else if (key === "program") {
			const at = `${value} `.indexOf(" ");
			const options = value.slice(at + 1).trim();
			const tasks = tasksOf(options).filter((task): task is Task => checkValue(Task, task) === undefined);
			program = { active: value.slice(0, at), options, tasks, pretend: options.includes("--pretend") };
		} else if (key === "holder") {
			const [scope, name, ...command] = value.split(" ");
			holders.push({ unit: unitOf(scope, name) ?? null, command: nameOf(command.join(" ")) });
		} else if (key === "aside") {
			const unit = unitOf(...(value.split(" ") as [string, string?]));
			if (unit !== undefined) aside.push(unit);
		} else if (key === "camerauser") {
			if (value !== "") users.add(nameOf(value));
		} else values.set(key, value);
	}
	const text = (key: string) => values.get(key) ?? "";
	const words = (key: string) => text(key).split(/\s+/);
	const cpu = counters(text("cpu"));
	const total = (Number.parseInt(text("MemTotal:"), 10) || 0) * 1024;
	const available = (Number.parseInt(text("MemAvailable:"), 10) || 0) * 1024;
	const volt = /=([\d.]+)V/.exec(text("volt"));
	return {
		cpu,
		snapshot: {
			at: at * 1000,
			host: text("host"),
			model: text("model"),
			uptime: Number(words("uptime")[0]) || 0,
			load: Number(words("load")[0]) || 0,
			cpu: percent(before, cpu),
			memory: { total, used: total - available },
			temperature: /^\d+$/.test(text("temp")) ? tenth(Number(text("temp")) / 1000) : null,
			throttled: throttles(text("throttled")),
			disk: { size: Number(words("disk")[1]) || 0, used: Number(words("disk")[2]) || 0 },
			fan: /^\d+$/.test(text("fan")) ? Number(text("fan")) : null,
			voltage: volt === null ? null : Math.round(Number(volt[1]) * 100) / 100,
			supply: /^[1-9]\d*$/.test(text("supply")) ? Number(text("supply")) / 1000 : null,
			cameras: values.has("cameras") ? cameras : null,
			hat: text("hat") === "" ? null : text("hat"),
			hailo: values.has("hailo") ? text("hailo") === "yes" : null,
			chip: chipOf(text("chip")),
			network: networkOf(text("net")),
			microphones: values.has("microphones") ? microphones : null,
			displays: values.has("displays") ? displays : null,
			cameraUsers: [...users],
			program,
			holders,
			aside,
			processes,
			services,
		},
	};
}

/** One `journalctl -o json` line; `undefined` for anything else. A message that isn't UTF-8 text comes as its bytes. */
export function logLine(json: string): LogLine | undefined {
	try {
		const entry = JSON.parse(json) as Record<string, unknown>;
		const at = Math.round(Number(entry.__REALTIME_TIMESTAMP) / 1000);
		if (!Number.isFinite(at)) return undefined;
		const text = Array.isArray(entry.MESSAGE)
			? new TextDecoder().decode(Uint8Array.from(entry.MESSAGE as number[]))
			: String(entry.MESSAGE ?? "");
		// A user's unit also carries the system unit that runs their manager (user@1000.service).
		const unit = String(entry._SYSTEMD_USER_UNIT ?? entry._SYSTEMD_UNIT ?? "").replace(/\.service$/, "");
		return { at, unit, text: text.slice(0, 16_000), cursor: String(entry.__CURSOR ?? "") };
	} catch {
		return undefined;
	}
}

/** Whether a line is a record for a program to read (`[TAG] {json}`): another plugin's, not for the log. */
export const isRecord = ({ text }: LogLine) => /^\[[A-Z][A-Z0-9_-]*\] \{.*\}$/.test(text);

/** `log` with `line` in its place by time, at most `max`; the same array for a line it has (a reconnect replays some). */
export function withLine(log: readonly LogLine[], line: LogLine, max: number): readonly LogLine[] {
	if (log.some(({ cursor }) => cursor === line.cursor)) return log;
	const after = log.findLastIndex(({ at }) => at <= line.at) + 1;
	return log.toSpliced(after, 0, line).slice(-max);
}
