// The settings as a person types them, and back: services as unit names with commas between them.
import type { MessageData } from "@earendil-works/pi-roam/v1";
import { HOST_PATTERN, HOT_DEFAULT, type Settings, UNIT_PATTERN } from "./contract.ts";
import { messages } from "./messages.ts";

export type Fields = { readonly host: string; readonly user: string; readonly system: string; readonly hot: string };

export const EMPTY: Fields = { host: "", user: "", system: "", hot: String(HOT_DEFAULT) };

export function fieldsOf({ host, services, hot }: Settings): Fields {
	const names = (user: boolean) =>
		services
			.filter((each) => each.user === user)
			.map(({ name }) => name)
			.join(", ");
	return { host, user: names(true), system: names(false), hot: String(hot) };
}

/** The settings the fields say, or what is wrong with them. */
export function settingsOf(fields: Fields): { readonly settings: Settings } | { readonly problem: MessageData } {
	const host = fields.host.trim();
	if (host === "") return { problem: messages.message("needHost") };
	if (!new RegExp(HOST_PATTERN).test(host)) return { problem: messages.message("badHost") };
	const services: Settings["services"] = [];
	for (const [text, user] of [
		[fields.user, true],
		[fields.system, false],
	] as const) {
		for (const typed of text.split(/[\s,]+/)) {
			const name = typed.replace(/\.service$/, "");
			if (name === "" || services.some((each) => each.name === name && each.user === user)) continue;
			if (!new RegExp(UNIT_PATTERN).test(name)) return { problem: messages.message("badService", name) };
			services.push({ name, user });
		}
	}
	const hot = Number(fields.hot);
	if (!Number.isInteger(hot) || hot < 40 || hot > 100) return { problem: messages.message("badHot") };
	return { settings: { host, services, hot } };
}
