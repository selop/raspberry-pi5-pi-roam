// The LEDs' own words. The rest are the sessions plugin's.
import { circuitBoardPlugin } from "./plugin.ts";

export const messages = circuitBoardPlugin.messages({
	en: { needsYou: "needs your answer" },
	de: { needsYou: "braucht deine Antwort" },
});
