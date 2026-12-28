// A Raspberry Pi in front of which nothing happens: a sample, then only `[STILL]` lines, for as long as the test looks.
console.log(`@@begin ${Math.floor(Date.now() / 1000)}\nhost raspi\n@@end`);
setInterval(() => {
	const at = Date.now();
	const MESSAGE = `[STILL] ${JSON.stringify({ src: "camera", t: at })}`;
	const line = {
		__REALTIME_TIMESTAMP: String(at * 1000),
		__CURSOR: String(at),
		_SYSTEMD_USER_UNIT: "my-app.service",
		MESSAGE,
	};
	console.log(`log ${JSON.stringify(line)}`);
}, 200);
