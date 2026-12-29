// An `ssh` of the test's own, first on the PATH: it answers the probe with two samples and a log line and stays open
// (or runs the program given as `live`), says no when its folder holds `down`, answers a command holding one of
// `answers`' keys with its text, runs one holding `runs` here, and writes down every other command it is given.
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { FIRST, journalLine, SECOND } from "./sample.ts";

export type Fake = {
	/** What the samples say instead, by key (`sample.ts`). */
	readonly over?: Readonly<Record<string, string>>;
	/** Journal lines after the first sample's. */
	readonly lines?: readonly string[];
	/** What a command is answered with, by a text it holds. */
	readonly answers?: Readonly<Record<string, string>>;
	/** Commands holding this text run on this machine, as they are; the starter programs' sockets are in the folder then. */
	readonly runs?: string;
	/** A Node program that stands in for the probe, printing what a Pi would as time goes by. */
	readonly live?: string;
};

const block = ({ at, lines }: { at: number; lines: string[] }, over: Fake["over"] = {}) =>
	[
		`@@begin ${at}`,
		...lines.map((line) => {
			const key = Object.keys(over).find((each) => line.startsWith(`${each} `));
			return key === undefined ? line : `${key} ${over[key]}`;
		}),
		"@@end",
	].join("\n");

/** Puts the fake first on this process's PATH; its folder. */
export async function fakeSsh({ over, lines = [], answers = {}, runs, live }: Fake = {}): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "selop-raspi-"));
	const log = [journalLine(1797697240000, "hello from the Pi"), ...lines].map((line) => `log ${line}\n`).join("");
	await writeFile(join(folder, "stream"), `${block(FIRST, over)}\n${log}${block(SECOND, over)}\n`);
	const cases = await Promise.all(
		Object.entries(answers).map(async ([part, answer], at) => {
			await writeFile(join(folder, `answer-${at}`), answer);
			return `*'${part}'*) cat "$here/answer-${at}"; exit;;`;
		}),
	);
	const stream = live === undefined ? 'cat "$here/stream"; exec sleep 600' : `exec '${process.execPath}' '${live}'`;
	const script = `#!/bin/sh
here='${folder}'
if [ -e "$here/down" ]; then echo 'ssh: connect to host pi port 22: No route to host' >&2; exit 255; fi
for last; do :; done
if [ "$last" = 'sh -s' ]; then ${stream}; fi
case "$last" in ${cases.join(" ")} *) ;; esac
echo "$*" >> "$here/ran"
${runs === undefined ? "" : `case "$last" in *'${runs}'*) exec sh -c "$last";; esac`}
case "$last" in *nginx*) echo 'sudo: a password is required' >&2; exit 1;; esac
`;
	await writeFile(join(folder, "ssh"), script);
	await chmod(join(folder, "ssh"), 0o755);
	if (runs !== undefined) {
		process.env.PI5_CAMERA_SOCKET = join(folder, "camera.sock");
		process.env.PI5_ASSISTANT_SOCKET = join(folder, "assistant.sock");
	}
	process.env.PATH = `${folder}${delimiter}${process.env.PATH}`;
	return folder;
}

export async function ranOn(folder: string): Promise<string> {
	return readFile(join(folder, "ran"), "utf8").catch(() => "");
}

export async function takeDown(folder: string): Promise<void> {
	await writeFile(join(folder, "down"), "");
}

export async function removeFake(folder: string): Promise<void> {
	delete process.env.PI5_CAMERA_SOCKET;
	delete process.env.PI5_ASSISTANT_SOCKET;
	process.env.PATH = process.env
		.PATH!.split(delimiter)
		.filter((each) => each !== folder)
		.join(delimiter);
	await rm(folder, { recursive: true, force: true });
}
