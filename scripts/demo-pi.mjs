// A made-up Raspberry Pi 5 with an AI HAT+ 2 for the demos: prints what the monitor's probe would, a sample a second,
// and a camera program's records, a dog walking past a sofa. Nothing here was recorded in anyone's home.
const begun = Date.now();
const say = (text, unit = "camera") => {
	const at = Date.now();
	console.log(
		`log ${JSON.stringify({ __REALTIME_TIMESTAMP: String(at * 1000), __CURSOR: `${at} ${text}`, _SYSTEMD_USER_UNIT: `${unit}.service`, MESSAGE: text })}`,
	);
};
const sees = (kind, fields = {}) =>
	say(`[SEES] ${JSON.stringify({ kind, src: "live view", t: Date.now(), ...fields })}`);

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
			"volt EXT5V_V volt(24)=5.12000000V",
			unit("camera", 86_000),
			unit("assistant", 86_000),
			`proc 812 ${(95 + 12 * Math.sin(second)).toFixed(1)} see.py`,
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
	setTimeout(() => say(text, "assistant"), 900 + n * 2200);
});

setTimeout(() => sees("start"), 400);
let last = 0;
const boxes = () => {
	const walked = Math.min((Date.now() - begun) / 10_000, 1);
	last = Date.now();
	sees("boxes", {
		t: last,
		things: [
			{ label: "sofa", score: 0.88, box: [0.02, 0.38, 0.5, 0.5] },
			{ label: "plant", score: 0.74, box: [0.82, 0.15, 0.15, 0.6] },
			{ label: "dog", score: 0.86 + 0.06 * Math.sin(walked * 20), box: [0.08 + 0.52 * walked, 0.52, 0.24, 0.36] },
		],
	});
};
setInterval(boxes, 450);
const describe = (after, look, text, said) =>
	setTimeout(() => {
		const frame = last;
		setTimeout(() => sees("about", { frame, text, ms: { first: look / 3, look } }), look + 150);
		setTimeout(() => sees("say", { frame, text: said }), look + 600);
	}, after);
describe(2600, 1700, "A dog lies next to a sofa in a bright room.", "The dog is resting by the sofa.");
describe(6300, 1500, "A dog walks across the room towards a plant.", "Now it is off to the plant.");
