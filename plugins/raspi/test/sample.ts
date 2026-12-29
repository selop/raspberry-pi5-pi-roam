/** Two samples' lines as the probe prints them on a Pi 5, 5 s apart (seconds since the epoch in their `at`). */
export const lines = (over: Record<string, string> = {}): string[] =>
	Object.entries({
		host: "raspi",
		model: "Raspberry Pi 5 Model B Rev 1.1",
		uptime: "1339.58 4753.89",
		load: "1.37 1.38 1.28 1/364 3297",
		cpu: "cpu  25467 4 13037 475389 32517 0 32 0 0 0",
		"MemTotal:": "       8256432 kB",
		"MemAvailable:": "   7269904 kB",
		temp: "51650",
		throttled: "throttled=0x0",
		disk: "/          62239682560 18944454656",
		fan: "2489",
		cameras: "yes",
		"camera 0": ": imx708 [4608x2592 10-bit RGGB] (/base/axi/pcie@1000120000/rp1/i2c@88000/imx708@1a)",
		supply: "5000",
		hat: "Raspberry Pi AI HAT+ 2",
		hailo: "yes",
		chip: "8.7 4632576 7395212 47.1",
		net: "wlan0 5120 830 -52",
		program: "inactive --task detection",
		holder: "user my-agent /usr/bin/python3 /home/pi/agent.py",
		microphones: "yes",
		microphone: "live USB PnP Sound Device",
		displays: "yes",
		display: "DSI-2 800x480 on touch",
		camerauser: "/usr/bin/python3 -u /home/pi/camera.py --task pose",
		volt: "     EXT5V_V volt(24)=5.08421000V",
		"unit user": "my-app LoadState=loaded\tActiveState=active\tNRestarts=0\tActiveEnterTimestamp=@1797696145\t",
		"unit system": "nginx LoadState=not-found\tActiveState=inactive\tNRestarts=0\tActiveEnterTimestamp=\t",
		...over,
	}).map(([key, value]) => `${key} ${value}`);

export const FIRST = { at: 1797697239, lines: lines({ temp: "45000" }) };
export const SECOND = {
	at: 1797697244,
	lines: [
		...lines({ cpu: "cpu  25541 4 13079 477306 32517 0 32 0 0 0" }),
		"proc 812 41.3 my app (x)",
		"proc 1 0.2 systemd",
	],
};

/** A journal line of `my-app` as `journalctl -o json` prints it, `at` epoch ms. */
export const journalLine = (at: number, text: string, cursor = `${at} ${text}`) =>
	JSON.stringify({
		__REALTIME_TIMESTAMP: String(at * 1000),
		__CURSOR: cursor,
		_SYSTEMD_USER_UNIT: "my-app.service",
		MESSAGE: text,
	});
