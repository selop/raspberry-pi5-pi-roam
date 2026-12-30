// A command on the Raspberry Pi that takes too long, through an `ssh` of the test's own.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { runFor } from "../ssh.ts";
import { fakeSsh, removeFake } from "./fake-ssh.node.ts";

it("says so when a command takes too long, and waits as long as it is told to", async () => {
	const folder = await fakeSsh();
	try {
		await writeFile(join(folder, "ssh"), "#!/bin/sh\nsleep 1\necho done\n");
		await assert.rejects(runFor("pi", "one\ntwo", context, 200), /no answer within 0\.2 s/);
		assert.equal(await runFor("pi", "one\ntwo", context, 20_000), "done\n");
	} finally {
		await removeFake(folder);
	}
});
