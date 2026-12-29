// A Raspberry Pi whose assistant is asked something as the test looks, and answers.
const print = (record) => {
	const at = Date.now();
	const MESSAGE = `[TALKS] ${JSON.stringify({ t: at, ...record })}`;
	const line = {
		__REALTIME_TIMESTAMP: String(at * 1000),
		__CURSOR: MESSAGE,
		_SYSTEMD_USER_UNIT: "my-app.service",
		MESSAGE,
	};
	console.log(`log ${JSON.stringify(line)}`);
};
const sample = () => console.log(`@@begin ${Math.floor(Date.now() / 1000)}\nhost raspi\n@@end`);
sample();
setInterval(sample, 5000);
setTimeout(() => {
	print({ kind: "start", by: "tap" });
	print({ kind: "mic", every: 50, levels: [0.1, 0.8, 0.4] });
	print({ kind: "partial", text: "Who are" });
	let more = 0;
	const timer = setInterval(() => {
		print({ kind: "mic", every: 50, levels: [0.2, 0.6, 0.9, 0.5, 0.3] });
		if (++more === 6) clearInterval(timer);
	}, 250);
}, 3000);
setTimeout(() => {
	print({ kind: "pause", by: "silence" });
	print({ kind: "heard", text: "Who are you?", engine: "Moonshine" });
}, 5000);
setTimeout(() => {
	print({ kind: "make", text: "Hello there, my friend." });
	print({ kind: "play", text: "Hello there, my friend." });
}, 6500);
