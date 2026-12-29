// A Raspberry Pi running the starter's own assistant with made-up talk, for as long as the test looks.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

console.log(
	`@@begin ${Math.floor(Date.now() / 1000)}\nhost raspi\nunit user pi5-assistant LoadState=loaded\tActiveState=active\t\n@@end`,
);
const program = fileURLToPath(new URL("../../../starter/assistant.py", import.meta.url));
const assistant = spawn("python3", ["-B", program, "--pretend"], { stdio: ["ignore", "ignore", "pipe"] });
let count = 0;
createInterface({ input: assistant.stderr }).on("line", (MESSAGE) => {
	count += 1;
	const line = {
		__REALTIME_TIMESTAMP: String(Date.now() * 1000),
		__CURSOR: String(count),
		_SYSTEMD_USER_UNIT: "pi5-assistant.service",
		MESSAGE,
	};
	console.log(`log ${JSON.stringify(line)}`);
});
const stop = () => {
	assistant.kill();
	process.exit();
};
process.on("SIGTERM", stop);
process.on("SIGHUP", stop);
