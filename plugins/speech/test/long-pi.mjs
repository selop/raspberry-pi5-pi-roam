// A Raspberry Pi whose assistant says something longer than the page has room for.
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
const text = "This is a long story about nothing at all. ".repeat(14).trim();
setTimeout(() => {
	print({ kind: "start", by: "tap" });
	// A sentence said before: this voice is fast.
	print({ kind: "play", text: "Well." });
}, 3000);
setTimeout(() => print({ kind: "played", text: "Well." }), 3420);
setTimeout(() => print({ kind: "play", text }), 3500);
