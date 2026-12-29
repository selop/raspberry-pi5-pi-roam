// The monitor's contract for other plugins' server code: a watched Pi's connection, shared. A plugin that reads what a
// program on the Pi prints follows its journal here instead of opening an SSH connection of its own. Local, so no
// caller is checked: whoever uses it checks first that its own caller may read the Pi's log.
import { arr, bool, event, int, method, num, obj, str } from "@earendil-works/pi-roam/v1";
import { LogLine, PiId } from "./contract.ts";
import { raspiPlugin } from "./plugin.ts";

/** Watched Pi `pi`; one that is gone or has no settings is never online. */
export const PiLink = raspiPlugin.local("link", {
	version: 1,
	params: { pi: PiId },
	members: {
		online: bool(),
		/** The Raspberry Pi's own clock at its newest sample (one every 5 s), in epoch ms; 0 before the first. */
		clock: num(),
		/**
		 * Each new journal line of the watched services as it arrives, records (`[TAG] {json}`) too. The last lines come
		 * again after a reconnect: tell them apart by `cursor`.
		 */
		line: event(LogLine),
		/** Each line of the camera program's live file (`docs/records.md`): records too fast for the journal, never repeated. */
		glimpse: event(str()),
		/** The newest `limit` journal lines starting with `prefix`, oldest first, as far back as the Pi keeps them. */
		history: method(
			obj({ prefix: str({ min: 1, max: 100 }), limit: int({ min: 1, max: 2000 }) }),
			obj({ lines: arr(LogLine) }),
		),
		/** Runs a shell command on the Pi (at most 30 s) and answers what it printed; a failing one rejects. */
		run: method(obj({ command: str({ min: 1, max: 10_000 }) }), obj({ stdout: str() })),
	},
});
