// The starter against what reads it: the camera program's records are ones Hailo vision understands, the detector's boxes
// land where they were seen, the scripts parse, and the onboarding prompt names plugins and files that exist.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { recordOf, sessionsOf } from "../../plugins/hailo-vision/records.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}/${path}`, "utf8");

it("the camera program prints records Hailo vision draws", () => {
	const { status, stderr } = spawnSync("python3", ["starter/camera.py", "--pretend", "--seconds", "1.2"], {
		cwd: ROOT,
		encoding: "utf8",
	});
	assert.equal(status, 0, stderr);
	const lines = stderr.trim().split("\n");
	const records = lines.flatMap((text, at) => recordOf({ text, cursor: String(at) }) ?? []);
	assert.equal(records.length, lines.length, "every line is a record");
	const [session] = sessionsOf(records.toSorted((a, b) => a.t - b.t));
	assert.deepEqual(
		[session!.source, session!.labels.toSorted(), session!.end !== null],
		["camera", ["couch", "dog"], true],
	);
	assert.match(session!.described[0]!.abouts[0]!.text, /--pretend/);
	assert.equal(session!.described[0]!.things?.length, 2);
});

it("puts a detector's boxes on the 16:9 frame", () => {
	// Lower middle of the padded square's picture part: the picture fills its top 9/16.
	const code = `
import sys; sys.path.insert(0, "starter"); import camera, json
rows = [[] for _ in camera.LABELS]; rows[16] = [(0.28125, 0.25, 0.5625, 0.75, 0.9), (0, 0, 1, 1, 0.1)]
print(len(camera.LABELS), json.dumps(camera.things_of(rows, 0.45)))`;
	const printed = execFileSync("python3", ["-B", "-c", code], { cwd: ROOT, encoding: "utf8" });
	assert.equal(printed.trim(), '80 [{"label": "dog", "score": 0.9, "box": [0.25, 0.5, 0.5, 0.5]}]');
});

it("has scripts sh accepts, and an installer that refuses what it can't pass on", () => {
	for (const script of ["detect.sh", "install.sh"]) execFileSync("sh", ["-n", `${ROOT}/starter/${script}`]);
	const install = (...args: string[]) => spawnSync("sh", [`${ROOT}/starter/install.sh`, ...args]).status;
	assert.deepEqual([install(), install("-oProxyCommand=x"), install("pi@pi", "--vlm", "$(x)")], [2, 2, 2]);
});

it("is onboarded by a prompt that knows every plugin, each off until then", () => {
	const prompt = read(".pi/prompts/onboard.md");
	for (const folder of readdirSync(`${ROOT}/plugins`)) {
		const { name, default: first } = JSON.parse(read(`plugins/${folder}/plugin.json`));
		assert.ok(prompt.includes(`\`${name}\``), name);
		assert.equal(first, "off", name);
	}
	for (const [, path] of prompt.matchAll(/`((?:starter|plugins)\/[\w./-]+)[^`]*`/g))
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
	])
		assert.ok(detect.includes(`say ${key} `) && prompt.includes(key), key);
});
