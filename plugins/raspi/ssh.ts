// The server's `ssh` to a watched Pi: one connection that streams the probe, kept until its signal ends, and one-off
// commands. It signs in as the server's user does (their keys, agent and ~/.ssh/config) and never asks for anything.
import { execFile, spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import type { Block } from "./parse.ts";

const OPTIONS = [
	...["-o", "BatchMode=yes"],
	...["-o", "ConnectTimeout=8"],
	...["-o", "ServerAliveInterval=5"],
	...["-o", "ServerAliveCountMax=2"],
	"-T",
];
/** No sample for this long after the last one: the stream hangs, even if ssh hasn't noticed. */
const STALL_MS = 20_000;
/** Until the first sample: ssh tries each of a name's addresses for its whole timeout, and says itself what failed. */
const FIRST_MS = 90_000;
const BACK_OFF_MS = { first: 2_000, most: 60_000 };

export type Probe = {
	readonly host: string;
	readonly script: string;
	readonly onBlock: (block: Block) => void;
	/** A log line's JSON. */
	readonly onLog: (json: string) => void;
	/** A line of the camera program's live file. */
	readonly onLive: (line: string) => void;
	/** The connection ended or never came, in ssh's words. */
	readonly onDown: (why: string) => void;
};

/** Streams the probe until `signal` aborts, connecting again after a drop (2 s, doubling to a minute). */
export async function follow(probe: Probe, signal: AbortSignal): Promise<void> {
	let wait = BACK_OFF_MS.first;
	while (!signal.aborted) {
		let sampled = false;
		const why = await once(
			{
				...probe,
				onBlock: (block) => {
					sampled = true;
					probe.onBlock(block);
				},
			},
			signal,
		);
		if (signal.aborted) return;
		probe.onDown(why);
		if (sampled) wait = BACK_OFF_MS.first;
		await delay(wait, undefined, { signal }).catch(() => {});
		wait = Math.min(wait * 2, BACK_OFF_MS.most);
	}
}

/** One connection, until it ends; why it did. */
function once({ host, script, onBlock, onLog, onLive }: Probe, signal: AbortSignal): Promise<string> {
	return new Promise((resolve) => {
		const child = spawn("ssh", [...OPTIONS, "--", host, "sh -s"], { stdio: "pipe" });
		const stop = () => child.kill();
		signal.addEventListener("abort", stop, { once: true });
		let said = "";
		let stall: NodeJS.Timeout | undefined;
		const expectWithin = (ms: number) => {
			clearTimeout(stall);
			stall = setTimeout(() => {
				said = `no answer for ${ms / 1000} s`;
				stop();
			}, ms);
		};
		const ended = (why: string) => {
			clearTimeout(stall);
			signal.removeEventListener("abort", stop);
			resolve(why);
		};
		expectWithin(FIRST_MS);
		child.stdin.on("error", () => {}); // ssh gone before it read the script: `close` says so
		child.stdin.end(script);
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			said = (said + chunk).slice(-500);
		});
		let rest = "";
		let block: Block | undefined;
		child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			const lines = (rest + chunk).split("\n");
			rest = lines.pop()!;
			for (const line of lines) {
				if (line.startsWith("log ")) onLog(line.slice(4));
				else if (line.startsWith("live ")) onLive(line.slice(5));
				else if (line.startsWith("@@begin ")) block = { at: Number(line.slice(8)), lines: [] };
				else if (line === "@@end" && block !== undefined) {
					expectWithin(STALL_MS);
					onBlock(block);
					block = undefined;
				} else block?.lines.push(line);
			}
		});
		child.on("error", (error) => ended(error.message));
		child.on("close", (code) => ended(said.trim().split("\n").at(-1) || `ssh ended (${code ?? "stopped"})`));
	});
}

/** Runs `command` on the Pi and answers what it printed; rejects with its last words when it fails or takes over `timeout` ms. */
function run(host: string, command: string, timeout: number, signal: AbortSignal | undefined): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(
			"ssh",
			[...OPTIONS, "--", host, command],
			{ timeout, maxBuffer: 16 << 20, signal },
			(error, stdout, stderr) => {
				if (error === null) resolve(stdout);
				else if (error.killed) reject(new Error(`no answer within ${timeout / 1000} s`));
				else reject(new Error((stderr.trim() || error.message).split("\n").at(-1)));
			},
		);
	});
}

/** `run` for a call: ends with it, and a failure is the caller's to read, in the Pi's own words. */
export async function runFor(host: string, command: string, ctx: Context, timeout = 30_000): Promise<string> {
	try {
		return await run(host, command, timeout, ctx.abortSignal);
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		const why = error instanceof Error ? error.message : String(error);
		throw invalid("args", `raspi: ${why}`, { message: messages.message("failed", why) });
	}
}
