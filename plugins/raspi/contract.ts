// The Pi kind (`selop.raspi.pi`): one Raspberry Pi watched over SSH, its settings, and what it looks like now. The
// samples, their history and the log live in the server's memory; settings and alarms are stored. Data only.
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
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { raspiPlugin } from "./plugin.ts";

/** How many samples the history holds: 30 minutes, one every 5 s. */
export const HISTORY_MAX = 360;
/** How many log lines are held. */
export const LOG_MAX = 200;
/** How many alarms are kept per Pi. */
export const ALARMS_MAX = 50;
/** The temperature that raises an alarm unless the settings say otherwise, in °C. */
export const HOT_DEFAULT = 75;

const orNull = <T>(schema: Schema<T>) => union([schema, nul()]);

/**
 * Where `ssh` connects: `host` or `user@host`, or an alias of the server's `~/.ssh/config`. Never starts with a dash,
 * so it can't be read as an option.
 */
export const HOST_PATTERN = "^(?:[A-Za-z0-9_][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._:-]*$";
export const HostName = str({ min: 1, max: 255, pattern: HOST_PATTERN });

/** A systemd unit's name. */
export const UNIT_PATTERN = "^[A-Za-z0-9][A-Za-z0-9@_.:-]*$";

/** A systemd unit to watch; `user` for one of the signed-in user's own (`systemctl --user`). */
export const ServiceName = obj({
	name: str({ min: 1, max: 200, pattern: UNIT_PATTERN }),
	user: bool(),
});
export type ServiceName = Static<typeof ServiceName>;

/** How many services one monitor watches. */
export const SERVICES_MAX = 20;

const SETTINGS = {
	host: HostName,
	services: arr(ServiceName, { max: SERVICES_MAX }),
	/** The alarm temperature in °C; it clears 3° below. */
	hot: int({ min: 40, max: 100 }),
};
export const Settings = obj(SETTINGS);
export type Settings = Static<typeof Settings>;
/** The settings to change; the others stay. */
export const SettingsChange = obj({
	host: opt(SETTINGS.host),
	services: opt(SETTINGS.services),
	hot: opt(SETTINGS.hot),
});

/** A use case of the starter's camera program, as its `--task` has it. */
export const Task = oneOf("detection", "pose", "segmentation", "depth");
export type Task = Static<typeof Task>;

export const Service = obj({
	name: str(),
	user: bool(),
	/** systemd's ActiveState (`active`, `failed`, …), or `not-found`. */
	active: str(),
	/** Epoch ms it became active; `null` when it isn't. */
	since: orNull(num()),
	restarts: int(),
});
export type Service = Static<typeof Service>;

/** One sample. Times are epoch ms, sizes bytes, temperatures °C; `null` is what this Pi doesn't tell. */
export const Snapshot = obj({
	at: num(),
	host: str(),
	model: str(),
	/** Seconds since boot. */
	uptime: num(),
	load: num(),
	/** Busy percent since the sample before; `null` on the first. */
	cpu: orNull(num()),
	memory: obj({ total: num(), used: num() }),
	temperature: orNull(num()),
	/** What throttles it now, and what did since boot; `null` without `vcgencmd`. */
	throttled: orNull(obj({ now: arr(str()), past: arr(str()) })),
	disk: obj({ size: num(), used: num() }),
	fan: orNull(num()),
	/** The 5 V supply (Pi 5). */
	voltage: orNull(num()),
	/** How many ampere the supply offers (Pi 5: 5 with the 27 W one). */
	supply: orNull(num()),
	/** The cameras the Raspberry Pi can use, ribbon and USB; `null` when it has no tool that lists them. */
	cameras: orNull(arr(obj({ name: str(), size: orNull(str()) }))),
	/** What the HAT on it calls itself (its ID chip), several with `; ` between; `null` without one, or with none that says. */
	hat: orNull(str()),
	/** Whether a Hailo chip is on its PCIe bus; `null` while that isn't known. */
	hailo: orNull(bool()),
	/** The Hailo chip itself: how busy it was since the sample before, in percent, its own memory and its °C; `null` where it doesn't tell. */
	chip: orNull(obj({ load: num(), memory: obj({ total: num(), used: num() }), temperature: num() })),
	/** The way to the network: bytes a second in and out since the sample before, and a Wi-Fi's signal in dBm (`null` for a cable). */
	network: orNull(obj({ name: str(), down: orNull(num()), up: orNull(num()), signal: orNull(num()) })),
	/** The USB microphones, and whether something is recording from each now; `null` where the kernel has no sound. */
	microphones: orNull(arr(obj({ name: str(), live: bool() }))),
	/** The connected screens by their connector (`DSI-1` on a ribbon cable, `HDMI-A-1`), whether they show a picture and can be touched; `null` where the kernel lists none. */
	displays: orNull(arr(obj({ name: str(), size: orNull(str()), on: bool(), touch: bool() }))),
	/** The programs using a camera now. */
	cameraUsers: arr(str()),
	/** The starter's camera program (`pi5-camera`): its unit's state and its options; `null` when it isn't installed. */
	program: orNull(obj({ active: str(), options: str(), tasks: arr(Task), pretend: bool() })),
	/** Who holds the Hailo chip or the camera, and the unit it belongs to; `null` for a program that is no service. */
	holders: arr(obj({ unit: orNull(ServiceName), command: str() })),
	/** The services the camera program took the chip from: they start again when its last use case is turned off. */
	aside: arr(ServiceName),
	/** The busiest processes, in percent of one core. */
	processes: arr(obj({ pid: int(), cpu: num(), command: str() })),
	services: arr(Service),
});
export type Snapshot = Static<typeof Snapshot>;

/** The connection and the newest sample; `down` is when the connection was lost. */
export const Now = obj({
	status: oneOf("connecting", "online", "offline"),
	down: orNull(num()),
	error: orNull(str()),
	snapshot: orNull(Snapshot),
});
export type Now = Static<typeof Now>;

/** What the history keeps of a sample. `null` as in `Snapshot`. */
export const Point = obj({
	cpu: orNull(num()),
	/** Percent used. */
	memory: num(),
	temperature: orNull(num()),
	voltage: orNull(num()),
	fan: orNull(num()),
	/** Whether something throttled it then. */
	throttled: orNull(bool()),
	/** Whether a program used a camera then. */
	camera: bool(),
	/** The Hailo chip: percent busy, percent of its memory used, °C. */
	chipLoad: orNull(num()),
	chipMemory: orNull(num()),
	chipTemperature: orNull(num()),
	/** Bytes a second over the network, both ways. */
	network: orNull(num()),
});
export type Point = Static<typeof Point>;

/** A journal line of a watched service; `cursor` is the journal's own id of it. */
export const LogLine = obj({ at: num(), unit: str(), text: str(), cursor: str() });
export type LogLine = Static<typeof LogLine>;

export const AlarmKind = oneOf("unreachable", "hot", "throttled", "power", "service", "camera");
export type AlarmKind = Static<typeof AlarmKind>;
/** An alarm that turned on, or went away (`cleared`). */
export const Alarm = obj({ at: num(), kind: AlarmKind, detail: str(), cleared: bool() });
export type Alarm = Static<typeof Alarm>;

/** A Pi's one view. */
export const PiView = raspiPlugin.view("pi");

export const PiKind = raspiPlugin.thing("pi", {
	version: 1,
	make: { atLeast: editor },
	state: {
		settings: orNull(Settings),
		now: Now,
		/** The last 30 minutes, oldest first. */
		history: arr(Point),
		/** The newest first. */
		alarms: arr(Alarm),
		/** The watched services' newest log lines, oldest first. */
		log: arr(LogLine),
	},
	methods: {
		/** Everything but the log, read once. */
		status: method(obj({}), obj({ settings: orNull(Settings), now: Now, alarms: arr(Alarm) })),
		/** The newest `limit` log lines, read once. */
		readLog: method(obj({ limit: int({ min: 1, max: LOG_MAX }) }), obj({ lines: arr(LogLine) })),
		/** Changes the settings given; needs the server's machine, whose SSH keys it uses. */
		configure: method(SettingsChange),
		/** Restarts one watched service; needs the server's machine too. */
		restart: method(ServiceName),
		/**
		 * Has the starter's camera program run these use cases, and no other; none hands the chip back. `stops`: the services
		 * that may be stopped for it. Another one holding the chip or the camera refuses it. Needs the server's machine too.
		 */
		runUseCases: method(obj({ tasks: arr(Task, { max: 4 }), stops: arr(ServiceName, { max: 10 }) })),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["settings", "now", "history", "alarms", "status"],
			atLeast: viewer,
		},
		// Apart from Read: a service's log may hold anything.
		logs: { label: messages.message("tickLogs"), gives: ["log", "readLog"], atLeast: participant },
		manage: {
			label: messages.message("tickManage"),
			gives: ["read", "configure", "restart", "runUseCases"],
			atLeast: editor,
		},
	},
	input: obj({ host: SETTINGS.host, services: opt(SETTINGS.services), hot: opt(SETTINGS.hot) }),
});

export type PiId = IdOf<typeof PiKind>;
export const PiId = str<PiId>({ min: 1, max: 200 });

/** An alarm in the Inbox of the place's Editors: someone acknowledges it, or it goes after a day. */
export const AlarmRequest = raspiPlugin.request("alarm", {
	version: 2,
	input: obj({ host: str(), kind: AlarmKind, detail: str() }),
	answer: obj({}),
	answeredBy: { atLeast: editor },
	title: messages.message("alarmTitle"),
	describe: ({ host, detail }) => `${host}: ${detail}`,
	lasts: 24 * 60 * 60 * 1000,
	// Version 2 knows one more kind of alarm: what version 1 stored is good as it is.
	migrate: { input: (old) => old as { host: string; kind: AlarmKind; detail: string }, answer: () => ({}) },
});
