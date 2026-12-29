// What a camera program says about its frames, as the plugins hold it: text, numbers and a coarse preview, never the
// camera's own picture.
import {
	arr,
	bool,
	int,
	lit,
	nul,
	num,
	obj,
	oneOf,
	type Schema,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { PiId, type Task } from "../contract.ts";

/** The most entries a camera's history shows: described frames, lines said alone, and sessions with neither. */
export const ENTRIES_MAX = 10;

const orNull = <T>(schema: Schema<T>) => union([schema, nul()]);

/** What a camera program can say about a frame; each of the plugins shows one of them. */
export const UseCase = oneOf("boxes", "poses", "masks", "depth");
export type UseCase = Static<typeof UseCase>;

/** Which of the starter's use cases finds each. */
export const TASKS: Readonly<Record<UseCase, Task>> = {
	boxes: "detection",
	poses: "pose",
	masks: "segmentation",
	depth: "depth",
};

/** One recognised thing: its label, how sure (0 to 1), and its box in 0 to 1 of the frame, from the top left. */
const THING = { label: str(), score: num(), x: num(), y: num(), w: num(), h: num() };
export const Thing = obj(THING);
export type Thing = Static<typeof Thing>;

/** A point in 0 to 1 of the frame. */
export const Point = obj({ x: num(), y: num() });
export type Point = Static<typeof Point>;

/** One person: a box, and their 17 body points in COCO's order (nose, eyes, ears, shoulders, …), each with how sure. */
export const Person = obj({ ...THING, points: arr(obj({ x: num(), y: num(), score: num() })) });
export type Person = Static<typeof Person>;

/** One thing with its outline. */
export const Shape = obj({ ...THING, outline: arr(Point) });
export type Shape = Static<typeof Shape>;

/** What was found in one frame. */
export const Result = union([
	obj({ kind: lit("boxes"), things: arr(Thing) }),
	obj({ kind: lit("poses"), things: arr(Person) }),
	obj({ kind: lit("masks"), things: arr(Shape) }),
	/** How far each cell is, row by row from the top left: two hex digits each, 00 the nearest and ff the farthest. */
	obj({ kind: lit("depth"), columns: int(), rows: int(), cells: str() }),
]);
export type Result = Static<typeof Result>;

/** A frame in a few big pixels, row by row from the top left: three hex digits each, red, green and blue. */
export const Preview = obj({ columns: int(), rows: int(), pixels: str() });
export type Preview = Static<typeof Preview>;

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

/** A described frame; `result` is `null` when what was found in it isn't known, `preview` when it has none. */
export const Frame = obj({ t: num(), result: orNull(Result), preview: orNull(Preview), abouts: arr(About) });
export type Frame = Static<typeof Frame>;

/** One start to end of a source (a live view, a photo): times are the Raspberry Pi's, in epoch ms. */
export const Session = obj({
	source: str(),
	start: num(),
	/** `null` while it runs, or when its program stopped without saying so. */
	end: orNull(num()),
	/** Its newest record. */
	last: num(),
	/** How many frames had a result, and every label in them. */
	frames: int(),
	labels: arr(str()),
	described: arr(Frame),
	/** Lines said with no description before them. */
	says: arr(Say),
});
export type Session = Static<typeof Session>;

export const Sight = obj({
	/** The Raspberry Pi it is on. */
	pi: orNull(PiId),
	/** The journal was read once (or the Raspberry Pi is away): what follows is what there is. */
	ready: bool(),
	/** The Raspberry Pi answers. */
	online: bool(),
	/** Results are arriving now. */
	live: bool(),
	/** The newest result. */
	newest: orNull(obj({ t: num(), source: str(), result: Result })),
	/** The newest preview of the run `newest` is from; `null` when its program prints none. */
	preview: orNull(Preview),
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
	/** The chip's own memory, in bytes, all that is in it counted; `null` for a chip without any, or one that didn't say. */
	memory: orNull(obj({ used: num(), total: num() })),
	/** Why it didn't identify itself, in hailortcli's words. */
	error: orNull(str()),
});
export type Chip = Static<typeof Chip>;
