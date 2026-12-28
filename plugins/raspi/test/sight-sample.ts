/** A camera program's records: a live view of boxes alone, then a described watch, on the Pi's clock from `start`. */
export function records(start: number): Record<string, unknown>[] {
	const dog = (x: number) => ({ label: "dog", score: 0.86, box: [x, 0.5, 0.25, 0.35] });
	const sofa = { label: "sofa", score: 0.8, box: [0, 0.4, 0.55, 0.5] };
	const watch = start + 60_000;
	return [
		{ kind: "start", src: "live", t: start },
		{ kind: "boxes", src: "live", t: start + 500, things: [dog(0.1), sofa] },
		{ kind: "boxes", src: "live", t: start + 1000, things: [dog(0.15)] },
		{ kind: "end", src: "live", t: start + 2000 },
		{ kind: "start", src: "watch", t: watch },
		{ kind: "boxes", src: "watch", t: watch + 500, things: [dog(0.1), sofa] },
		{
			kind: "about",
			src: "watch",
			t: watch + 5200,
			frame: watch + 500,
			text: "A dog lies next to a sofa.",
			ms: { first: 1500, look: 4600 },
		},
		{ kind: "say", src: "watch", t: watch + 5600, frame: watch + 500, text: "There he lies." },
		{ kind: "boxes", src: "watch", t: watch + 13_000, things: [dog(0.35)] },
		{ kind: "about", src: "watch", t: watch + 17_800, frame: watch + 13_000, text: "A dog stands up.", ms: {} },
		{ kind: "say", src: "watch", t: watch + 18_200, frame: watch + 999, text: "Up he gets." },
	];
}

export const lineOf = (record: Record<string, unknown>) => `[SEES] ${JSON.stringify(record)}`;

/** What the chip command prints on a Pi 5 with an AI HAT+ 2 (a Hailo-10H), its camera program holding the chip. */
export const CHIP = `hat Raspberry Pi AI HAT+ 2
link 8.0 GT/s PCIe x1
driver hailo1x_pci 5.5.0
runtime HailoRT-CLI version 5.5.0
device /dev/h1x-0
user  812 /usr/bin/python3 -u camera.py --live
identify Executing on device: 0001:01:00.0
identify Identifying board
identify Firmware Version: 5.5.0 (release,app)
identify Device Architecture: HAILO10H
memory 4588960 7395212
`;
