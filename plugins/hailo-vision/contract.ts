// The camera kind (`selop.hailo-vision.camera`): what the camera program on one watched Raspberry Pi (`selop.raspi`)
// says it sees, read from its journal, and its Hailo chip. Text and numbers only. Data only: every facet imports it.
import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	type Schema,
	type Static,
	str,
	union,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { PiId } from "../raspi/contract.ts";
import { messages } from "./messages.ts";
import { visionPlugin } from "./plugin.ts";

/** The most sessions a camera shows. */
export const SESSIONS_MAX = 20;

const orNull = <T>(schema: Schema<T>) => union([schema, nul()]);

/** One recognised thing: its label, how sure (0 to 1), and its box in 0 to 1 of the frame, from the top left. */
export const Thing = obj({ label: str(), score: num(), x: num(), y: num(), w: num(), h: num() });
export type Thing = Static<typeof Thing>;

/** A line the program said about a frame, `secs` seconds after it. */
export const Say = obj({ t: num(), text: str(), secs: num() });
export type Say = Static<typeof Say>;

/** What the vision model said about a frame, `secs` after it: `look` seconds of work, `first` to its first word. */
export const About = obj({
	t: num(),
	text: str(),
	secs: num(),
	first: orNull(num()),
	look: orNull(num()),
	says: arr(Say),
});
export type About = Static<typeof About>;

/** A described frame; `things` is `null` when its boxes are no longer known. */
export const Frame = obj({ t: num(), things: orNull(arr(Thing)), abouts: arr(About) });
export type Frame = Static<typeof Frame>;

/** One start to end of a source (a live view, a photo): times are the Raspberry Pi's, in epoch ms. */
export const Session = obj({
	source: str(),
	start: num(),
	/** `null` while it runs, or when its program stopped without saying so. */
	end: orNull(num()),
	/** Its newest record. */
	last: num(),
	/** How many frames had boxes, and every label in them. */
	frames: int(),
	labels: arr(str()),
	described: arr(Frame),
	/** Lines said with no description before them. */
	says: arr(Say),
});
export type Session = Static<typeof Session>;

export const Sight = obj({
	/** The journal was read once (or the Raspberry Pi is away): what follows is what there is. */
	ready: bool(),
	/** The Raspberry Pi answers. */
	online: bool(),
	/** Boxes are arriving now. */
	live: bool(),
	/** The newest boxes. */
	newest: orNull(obj({ t: num(), source: str(), things: arr(Thing) })),
	/** The newest first. */
	sessions: arr(Session),
	/** What the program last said it loaded onto the chip; `null` when it unloaded or never said. */
	loaded: orNull(obj({ at: num(), models: str(), runtime: orNull(str()) })),
});
export type Sight = Static<typeof Sight>;

/**
 * Where the way from the board to a working chip breaks: the PCIe link (`link`), its driver (`driver`), the driver's
 * device file (`device`), or the chip's own answer (`answer`); `null` when it works.
 */
export const ChipFault = oneOf("link", "driver", "device", "answer");

export const Chip = obj({
	fault: orNull(ChipFault),
	/** The HAT the Raspberry Pi identified by its ID chip, such as an AI HAT+; `null` for none. */
	hat: orNull(str()),
	/** The chip's PCIe link as it came up (`8.0 GT/s PCIe x1`). */
	link: orNull(str()),
	/** The kernel driver, and its version. */
	driver: orNull(str()),
	/** Its device file. */
	device: orNull(str()),
	/** The programs holding it. */
	users: arr(obj({ pid: int(), command: str() })),
	architecture: orNull(str()),
	firmware: orNull(str()),
	/** The HailoRT installed; it has to fit the driver and the firmware. */
	runtime: orNull(str()),
	/** Why it didn't identify itself, in hailortcli's words. */
	error: orNull(str()),
});
export type Chip = Static<typeof Chip>;

export const CameraView = visionPlugin.view("camera");

export const CameraKind = visionPlugin.thing("camera", {
	version: 1,
	make: { atLeast: editor },
	state: { sight: whileFollowed(Sight) },
	methods: {
		/** Asks the chip now. */
		chip: method(obj({}), Chip),
	},
	ticks: {
		// As the Pi's log, which it is read from.
		read: { label: messages.message("tickRead"), gives: ["sight", "chip"], atLeast: participant },
	},
	input: obj({ pi: PiId }),
});

export type CameraId = IdOf<typeof CameraKind>;
export const CameraId = str<CameraId>({ min: 1, max: 200 });

export const SessionLimit = opt(int({ min: 1, max: SESSIONS_MAX }));
