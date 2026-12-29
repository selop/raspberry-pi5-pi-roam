// The command that presses the starter's assistant's button (`starter/assistant.py`). Pure.

/** What `pressCommand` prints when no assistant takes buttons. */
export const NOBODY = "nobody listens";

/** Shell: tells the assistant to listen, or to stop, over the socket only its own user reaches. `PI5_ASSISTANT_SOCKET` is only for tests. */
export function pressCommand(on: boolean): string {
	const send = [
		"import os,socket",
		'path=os.environ.get("PI5_ASSISTANT_SOCKET") or "/run/user/%d/pi5-assistant.sock"%os.getuid()',
		`try: socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM).sendto(b"{\\"on\\": ${on}}",path)`,
		`except OSError: print("${NOBODY}")`,
	].join("\n");
	return `python3 -c '${send}'`;
}
