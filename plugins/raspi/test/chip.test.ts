// The way from the board to the chip: read whole, and named at the step where it breaks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { it } from "node:test";
import { CHIP_COMMAND, chipOf } from "../sight/chip.ts";
import { CHIP } from "./sight-sample.ts";

it("reads a working chip", () => {
	assert.deepEqual(chipOf(CHIP), {
		fault: null,
		hat: "Raspberry Pi AI HAT+ 2",
		link: "8.0 GT/s PCIe x1",
		driver: "hailo1x_pci 5.5.0",
		device: "/dev/h1x-0",
		users: [{ pid: 812, command: "camera.py" }],
		architecture: "HAILO10H",
		firmware: "5.5.0",
		runtime: "5.5.0",
		memory: { used: 4588960 * 1024, total: 7395212 * 1024 },
		error: null,
	});
	// A chip that couldn't tell, and one without memory of its own.
	assert.equal(chipOf(CHIP.replace(/memory .*/, "memory -1 -1")).memory, null);
	assert.equal(chipOf(CHIP.replace(/memory .*\n/, "")).memory, null);
});

it("names the step that breaks", () => {
	const upTo = (step: string) => chipOf(CHIP.slice(0, CHIP.indexOf(`\n${step} `) + 1)).fault;
	// What a Pi 5 printed whose HAT had come loose.
	assert.equal(chipOf("hat \nruntime HailoRT-CLI version 5.5.0\n").fault, "link");
	assert.equal(upTo("driver"), "driver");
	assert.equal(upTo("device"), "device");
	const silent = chipOf(`${CHIP.slice(0, CHIP.indexOf("identify"))}identify [HailoRT] [error] Device is in use\n`);
	assert.deepEqual([silent.fault, silent.error], ["answer", "[HailoRT] [error] Device is in use"]);
});

it("asks with a script sh accepts", () => {
	execFileSync("sh", ["-n"], { input: CHIP_COMMAND });
});
