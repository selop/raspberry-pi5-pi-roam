// The texts people read in every plugin that shows a camera's use case; each plugin makes its own catalog of them, with
// its own title. Labels, descriptions and sources stay as the camera program writes them.
import type { plugin } from "@earendil-works/pi-roam/v1";

type Plugin = ReturnType<typeof plugin>;

/** The catalog of `maker`'s plugin, titled `title`. */
export function sightMessages(maker: Plugin, title: { readonly en: string; readonly de: string }) {
	return maker.messages({
		en: {
			kindTitle: title.en,
			view: "Sight",
			tickRead: "See",
			tickTidy: "Delete the history",
			loading: "Reading…",
			offline: "The Raspberry Pi is unreachable. This is what it said last.",
			now: "Now",
			lastFrame: "Last frame",
			boxes: (list: string) => `Recognised: ${list}`,
			noPictures: "Numbers and text only: no camera picture leaves the Raspberry Pi.",
			coarse: (columns: number, rows: number) =>
				`A preview of ${columns} × ${rows} pixels: the camera's own picture stays on the Raspberry Pi.`,
			chip: "Hailo chip",
			faultLink:
				"No Hailo on the PCIe bus. Shut the Raspberry Pi down, unplug it, and check that the HAT sits firmly and its ribbon cable is pushed in and locked at both ends.",
			faultDriver:
				"The chip is on the PCIe bus, but its driver isn't loaded. Install the one for this kernel and HailoRT, then restart the Raspberry Pi.",
			faultDevice: "The driver is loaded, but it made no device. Look for hailo in the kernel's log (dmesg).",
			faultAnswer: "The chip is there, but didn't identify itself. A program using it may hold it just now.",
			hat: "HAT",
			link: "PCIe link",
			driver: "Driver",
			architecture: "Chip",
			firmware: "Firmware",
			runtime: "HailoRT",
			memory: "Memory",
			memoryUsed: (used: string, total: string) => `${used} of ${total} GB`,
			missing: "not found",
			usedBy: (names: string) => `in use by ${names}`,
			idle: "nobody uses it",
			loaded: (models: string) => `loaded: ${models}`,
			refresh: "Check the chip again",
			sessions: "Sessions",
			nothing: "Nothing here yet. The camera program's records show here as they come.",
			deleteHistory: "Delete history",
			deleteTitle: "Delete this history?",
			deleteText:
				"These sessions go from this view for everyone, and for agents. It can't be undone. The Raspberry Pi's own log keeps its lines until it makes room for new ones, and other views that read it still show them.",
			deleteAct: "Delete",
			running: "running",
			frames: (count: number) => (count === 1 ? "1 frame" : `${count} frames`),
			noDescription: "No descriptions.",
			after: (seconds: string) => `+${seconds} s`,
			timing: (before: string, first: string, rest: string) =>
				`${before} s before the vision model, ${first} s to its first word, ${rest} s for the rest`,
			alone: "Said without a description",
			pi: "Raspberry Pi",
			choosePi: "Choose a Raspberry Pi",
			noPi: "Add a Raspberry Pi here first (its monitor), then this.",
			notThePi: "You can't read that Raspberry Pi's log here.",
			none: "nothing",
			noResult: "Nothing yet",
			unknownFrame: "What was found in it isn't known.",
			depthMap: "How far things are: the brighter, the nearer",
		},
		de: {
			kindTitle: title.de,
			view: "Blick",
			tickRead: "Sehen",
			tickTidy: "Verlauf löschen",
			loading: "Liest…",
			offline: "Der Raspberry Pi ist nicht erreichbar. Das hat er zuletzt gemeldet.",
			now: "Jetzt",
			lastFrame: "Letztes Bild",
			boxes: (list: string) => `Erkannt: ${list}`,
			noPictures: "Nur Zahlen und Text: Kein Kamerabild verlässt den Raspberry Pi.",
			coarse: (columns: number, rows: number) =>
				`Eine Vorschau aus ${columns} × ${rows} Pixeln: Das Kamerabild selbst bleibt auf dem Raspberry Pi.`,
			chip: "Hailo-Chip",
			faultLink:
				"Kein Hailo am PCIe-Bus. Fahre den Raspberry Pi herunter, zieh den Stecker und prüfe, ob das HAT fest sitzt und das Flachbandkabel an beiden Enden eingesteckt und verriegelt ist.",
			faultDriver:
				"Der Chip hängt am PCIe-Bus, aber sein Treiber ist nicht geladen. Installiere den passenden für diesen Kernel und HailoRT und starte den Raspberry Pi neu.",
			faultDevice: "Der Treiber ist geladen, hat aber kein Gerät angelegt. Suche im Kernel-Log (dmesg) nach hailo.",
			faultAnswer: "Der Chip ist da, hat sich aber nicht gemeldet. Vielleicht hält ihn gerade ein Programm.",
			hat: "HAT",
			link: "PCIe-Verbindung",
			driver: "Treiber",
			architecture: "Chip",
			firmware: "Firmware",
			runtime: "HailoRT",
			memory: "Speicher",
			memoryUsed: (used: string, total: string) => `${used} von ${total} GB`,
			missing: "nicht gefunden",
			usedBy: (names: string) => `benutzt von ${names}`,
			idle: "niemand benutzt ihn",
			loaded: (models: string) => `geladen: ${models}`,
			refresh: "Chip noch einmal prüfen",
			sessions: "Sitzungen",
			deleteHistory: "Verlauf löschen",
			deleteTitle: "Diesen Verlauf löschen?",
			deleteText:
				"Diese Sitzungen verschwinden aus dieser Ansicht, für alle und auch für Agenten. Das lässt sich nicht rückgängig machen. Das Log des Raspberry Pi behält seine Zeilen, bis es Platz für neue braucht, und andere Ansichten, die es lesen, zeigen sie weiter.",
			deleteAct: "Löschen",
			nothing: "Hier ist noch nichts. Die Meldungen des Kameraprogramms erscheinen hier, sobald sie kommen.",
			running: "läuft",
			frames: (count: number) => (count === 1 ? "1 Bild" : `${count} Bilder`),
			noDescription: "Keine Beschreibungen.",
			after: (seconds: string) => `+${seconds} s`,
			timing: (before: string, first: string, rest: string) =>
				`${before} s vor dem Bildmodell, ${first} s bis zum ersten Wort, ${rest} s für den Rest`,
			alone: "Ohne Beschreibung gesagt",
			pi: "Raspberry Pi",
			choosePi: "Wähle einen Raspberry Pi",
			noPi: "Füge hier zuerst einen Raspberry Pi hinzu (seinen Monitor), dann dies.",
			notThePi: "Du kannst das Log dieses Raspberry Pi hier nicht lesen.",
			none: "nichts",
			noResult: "Noch nichts",
			unknownFrame: "Was darin gefunden wurde, ist nicht bekannt.",
			depthMap: "Wie weit alles weg ist: je heller, desto näher",
		},
	});
}

export type SightMessages = ReturnType<typeof sightMessages>;
