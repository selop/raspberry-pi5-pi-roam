// A made-up Raspberry Pi 5 with an AI HAT+ 2 for the demos: prints what the monitor's probe would, a sample a second,
// and what the starter's camera program says with --pretend (`DEMO_TASK` its task), or a voice assistant (`speech`). Nothing here was recorded anywhere.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { talk } from "./demo-talk.mjs";

const task = process.env.DEMO_TASK ?? "detection";
const begun = Date.now();
const say = (text, unit = "pi5-camera") => {
	const at = Date.now();
	console.log(
		`log ${JSON.stringify({ __REALTIME_TIMESTAMP: String(at * 1000), __CURSOR: `${at} ${text}`, _SYSTEMD_USER_UNIT: `${unit}.service`, MESSAGE: text })}`,
	);
};
let busy = 4_000_000;
let idle = 40_000_000;
const sample = () => {
	const second = (Date.now() - begun) / 1000;
	const share = 0.34 + 0.12 * Math.sin(second / 1.7) + 0.05 * Math.sin(second * 2.3);
	busy += Math.round(400 * share);
	idle += Math.round(400 * (1 - share));
	const at = Math.floor(Date.now() / 1000);
	const unit = (name, since) =>
		`unit user ${name} LoadState=loaded\tActiveState=active\tNRestarts=0\tActiveEnterTimestamp=@${at - since}`;
	console.log(
		[
			`@@begin ${at}`,
			"host pi5",
			"model Raspberry Pi 5 Model B Rev 1.1",
			`uptime ${273_840 + second} 0`,
			`load ${(1.2 + share).toFixed(2)} 1.1 1.0 2/300 1`,
			`cpu cpu ${busy} 0 0 ${idle} 0 0 0 0 0 0`,
			"MemTotal: 8256432 kB",
			`MemAvailable: ${Math.round(4_300_000 - 250_000 * Math.sin(second / 3))} kB`,
			`temp ${Math.round(54_000 + Math.min(second, 9) * 900 + 300 * Math.sin(second * 2))}`,
			"throttled throttled=0x0",
			"disk / 62239682560 18944454656",
			`fan ${Math.round(2400 + second * 90)}`,
			"supply 5000",
			"hat Raspberry Pi AI HAT+ 2",
			"hailo yes",
			`chip ${(38 + 30 * Math.sin(second / 1.3)).toFixed(1)} ${Math.round(3_600_000 + 150_000 * Math.sin(second / 4))} 7395212 ${(47 + second * 0.2).toFixed(1)}`,
			`net wlan0 ${Math.round(42_000 + 30_000 * Math.sin(second))} ${Math.round(18_000 + 9000 * Math.cos(second * 1.4))} -48`,
			"microphones yes",
			"microphone live USB PnP Sound Device",
			"displays yes",
			"display DSI-2 800x480 on touch",
			"cameras yes",
			"camera 0 : imx708 [4608x2592 10-bit RGGB] (made up)",
			"camerauser /usr/bin/python3 camera.py",
			`program ${task === "speech" ? "inactive --task detection" : `active --task ${task} --vlm Qwen3-VL-2B-Instruct.hef`}`,
			`holder user ${task === "speech" ? "pi5-assistant python3 assistant.py" : "pi5-camera python3 camera.py"}`,
			"volt EXT5V_V volt(24)=5.12000000V",
			unit("pi5-camera", 86_000),
			unit("pi5-assistant", 86_000),
			`proc 812 ${(95 + 12 * Math.sin(second)).toFixed(1)} camera.py`,
			`proc 640 ${(22 + 4 * Math.cos(second)).toFixed(1)} assistant`,
			"proc 433 6.1 pipewire",
			"@@end",
		].join("\n"),
	);
};
sample();
setInterval(sample, 1000);

const CHAT = ["listening", "heard: what is the dog doing?", "answered in 1.4 s", "listening"];
CHAT.forEach((text, n) => {
	setTimeout(() => say(text, "pi5-assistant"), 900 + n * 2200);
});

if (task === "speech") setTimeout(() => talk((record) => say(record, "pi5-assistant")), 3000);

const program = fileURLToPath(new URL("../starter/camera.py", import.meta.url));
const options = ["-B", program, "--pretend", "--task", task, "--describe-every", "5"];
let camera;
// Once the page is there, so that it sees the first frame.
setTimeout(() => {
	if (task === "speech") return;
	camera = spawn("python3", options, { stdio: ["ignore", "ignore", "pipe"] });
	createInterface({ input: camera.stderr }).on("line", (line) => say(line));
}, 3000);
process.on("SIGTERM", () => {
	camera?.kill();
	process.exit();
});
