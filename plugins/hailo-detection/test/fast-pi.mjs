// A Raspberry Pi whose camera program sees a cat in every look: the journal says it is still there, the live file where.
import "./still-pi.mjs";

setInterval(() => {
	const at = { src: "watch", t: Date.now() };
	const things = [{ label: "cat", score: 0.91, box: [Math.random() / 2, 0, 0.5, 0.5] }];
	console.log(`live [PREVIEW] ${JSON.stringify({ ...at, columns: 1, rows: 1, pixels: "abc" })}`);
	console.log(`live [SEES] ${JSON.stringify({ ...at, kind: "boxes", things })}`);
}, 100);
