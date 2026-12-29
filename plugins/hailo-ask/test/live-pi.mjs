// A Raspberry Pi running the starter's own camera program with made-up things, for as long as the test looks.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const program = fileURLToPath(new URL("../../../starter/camera.py", import.meta.url));
const camera = spawn("python3", ["-B", program, "--pretend"], { stdio: ["ignore", "ignore", "pipe"] });
let count = 0;
createInterface({ input: camera.stderr }).on("line", (MESSAGE) => {
	// Its first line comes once its socket is open: only then does it run for whoever asks.
	if (count === 0)
		console.log(`@@begin ${Math.floor(Date.now() / 1000)}\nhost raspi\nprogram active --pretend\n@@end`);
	count += 1;
	const line = {
		__REALTIME_TIMESTAMP: String(Date.now() * 1000),
		__CURSOR: String(count),
		_SYSTEMD_USER_UNIT: "pi5-camera.service",
		MESSAGE,
	};
	console.log(`log ${JSON.stringify(line)}`);
});
const stop = () => {
	camera.kill();
	process.exit();
};
process.on("SIGTERM", stop);
process.on("SIGHUP", stop);
