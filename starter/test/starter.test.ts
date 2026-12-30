// The starter against what reads it: the programs' records are ones the plugins understand, the scripts parse, and the onboarding prompt names plugins and files that exist.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { isFor, previewOf, recordOf, sessionsOf, withRecords } from "../../plugins/raspi/sight/records.ts";
import { recordOf as talksOf, turnsOf } from "../../plugins/speech/records.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}/${path}`, "utf8");

it("the camera program prints records each use case's plugin draws", () => {
	const options = [
		"-B",
		"starter/camera.py",
		"--pretend",
		"--seconds",
		"1.2",
		"--task",
		"detection,pose,segmentation,depth",
	];
	const { status, stderr } = spawnSync("python3", options, { cwd: ROOT, encoding: "utf8" });
	assert.equal(status, 0, stderr);
	const lines = stderr.trim().split("\n");
	const records = lines.flatMap((text, at) => recordOf({ text, cursor: String(at) }) ?? []);
	const previews = lines.flatMap((text) => previewOf({ text }) ?? []);
	assert.equal(records.length + previews.length, lines.length, "every line is a record");
	assert.ok(previews.length > 0);
	const labels = { boxes: ["couch", "dog"], poses: ["person"], masks: ["couch", "dog"], depth: [] };
	for (const use of ["boxes", "poses", "masks", "depth"] as const) {
		const [session] = sessionsOf(withRecords([], records.filter(isFor(use))), previews);
		assert.deepEqual([session!.labels.toSorted(), session!.end !== null], [labels[use], true], use);
		assert.match(session!.described[0]!.abouts[0]!.text, /--pretend/);
		assert.equal(session!.described[0]!.result?.kind, use);
		assert.ok(session!.described[0]!.preview, "the described frame's preview");
	}
});

it("the voice assistant prints records the pipeline draws", () => {
	const options = ["-B", "starter/assistant.py", "--pretend", "--once"];
	const { status, stderr } = spawnSync("python3", options, { cwd: ROOT, encoding: "utf8" });
	assert.equal(status, 0, stderr);
	const lines = stderr.trim().split("\n");
	const records = lines.flatMap((text, at) => talksOf({ text, cursor: String(at) }) ?? []);
	assert.equal(records.length, lines.length, "every line is a record");
	const [turn, ...more] = turnsOf(records);
	assert.deepEqual([more.length, turn!.words, turn!.end !== null], [0, "Why is the sky blue?", true]);
	assert.ok(turn!.mic && turn!.speaker && turn!.sentences.every(({ played }) => played !== null));
});

it("has scripts sh accepts, and an installer that refuses what it can't pass on", () => {
	for (const script of ["detect.sh", "install.sh", "install-assistant.sh", "install-face.sh"])
		execFileSync("sh", ["-n", `${ROOT}/starter/${script}`]);
	for (const script of ["install.sh", "install-assistant.sh", "install-face.sh"]) {
		const install = (...args: string[]) => spawnSync("sh", [`${ROOT}/starter/${script}`, ...args]).status;
		assert.deepEqual([install(), install("-oProxyCommand=x"), install("pi@pi", "--llm", "$(x)")], [2, 2, 2], script);
	}
});

it("installs a camera program that starts with the Raspberry Pi, unless who stood aside for it does", () => {
	const home = mkdtempSync(join(tmpdir(), "selop-install-"));
	try {
		const bin = {
			ssh: 'shift 2; exec sh -c "$1"',
			scp: "exit 0",
			systemctl: `case "$*" in *is-enabled*) [ -e "$HOME/at-start" ] ;; *able*) echo "$*" >>"$HOME/did" ;; esac`,
			journalctl: `echo '[SEES] {"kind":"boxes"}'`,
		};
		mkdirSync(join(home, "bin"));
		for (const [name, script] of Object.entries(bin))
			writeFileSync(join(home, "bin", name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
		const env = { ...process.env, HOME: home, PATH: `${home}/bin:${process.env.PATH}` };
		const install = () => {
			const { status, stderr } = spawnSync("sh", [`${ROOT}/starter/install.sh`, "pi@pi"], { env, encoding: "utf8" });
			assert.equal(status, 0, stderr);
			return readFileSync(join(home, "did"), "utf8").trim().split("\n").at(-1);
		};
		assert.equal(install(), "--user enable pi5-camera");
		writeFileSync(join(home, "pi5-camera/stood-aside"), "user my-agent\n");
		assert.equal(install(), "--user enable pi5-camera");
		writeFileSync(join(home, "at-start"), "");
		assert.equal(install(), "--user disable pi5-camera");
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

it("is onboarded by a prompt that knows every plugin, each off until then", () => {
	const prompt = read(".pi/prompts/onboard.md");
	for (const folder of readdirSync(`${ROOT}/plugins`)) {
		const { name, default: first } = JSON.parse(read(`plugins/${folder}/plugin.json`));
		assert.ok(prompt.includes(`\`${name}\``), name);
		assert.equal(first, "off", name);
	}
	for (const [, path] of prompt.matchAll(/`((?:starter|plugins|docs)\/[\w./-]+)[^`]*`/g))
		assert.ok(existsSync(`${ROOT}/${path}`), path);
	// What the prompt decides by is what the detector prints.
	const detect = read("starter/detect.sh");
	for (const key of [
		"hailo_link",
		"hailo_driver",
		"hailo_device",
		"hailo_chip",
		"hailo_user",
		"camera_user",
		"user_service",
		"sound_output",
	])
		assert.ok(detect.includes(`say ${key} `) && prompt.includes(key), key);
});
