// Asking a Raspberry Pi for its Hailo chip: the command, and its answer read. Pure.
import type { Chip } from "./contract.ts";

/**
 * The way from the board to the chip, step by step, from `/proc` and `/sys` (1e60 is Hailo's PCI vendor id): the HAT's ID
 * chip, the PCIe link, the driver, its device file (`/dev/hailo0`, or `/dev/h1x-0` for a Hailo-10H from HailoRT 5.5 on),
 * who holds it, and what the chip calls itself.
 */
export const CHIP_COMMAND = `
echo "hat $(tr -d '\\0' 2>/dev/null </proc/device-tree/hat/product)"
for pci in /sys/bus/pci/devices/*; do
  [ "$(cat "$pci/vendor" 2>/dev/null)" = 0x1e60 ] || continue
  echo "link $(cat "$pci/current_link_speed") x$(cat "$pci/current_link_width")"
done
for module in /sys/module/hailo*; do
  [ -e "$module" ] && echo "driver $(basename "$module") $(cat "$module/version" 2>/dev/null)"
done
echo "runtime $(hailortcli --version 2>/dev/null | head -1)"
device=$(ls /dev/hailo[0-9]* /dev/h1x-[0-9]* 2>/dev/null | head -1)
[ -n "$device" ] || exit 0
echo "device $device"
for pid in $(fuser "$device" 2>/dev/null); do echo "user $(ps -o pid=,args= -p "$pid" | cut -c1-200)"; done
timeout 8 hailortcli fw-control identify 2>&1 | sed 's/^/identify /'
true
`;

/** A program by its short name: the script for an interpreter's (`python see.py`), else the program itself. */
function nameOf(args: string): string {
	const words = args.split(/\s+/);
	const program = words[0]!.split("/").at(-1)!;
	if (!/^(python|node|bash|sh)[\d.]*$/.test(program)) return program;
	const script = words.slice(1).find((word) => !word.startsWith("-"));
	return script?.split("/").at(-1) ?? program;
}

export function chipOf(stdout: string): Chip {
	const lines = stdout.split("\n");
	const after = (key: string) =>
		lines.flatMap((line) => (line.startsWith(`${key} `) ? line.slice(key.length + 1).trim() || [] : []));
	const first = (key: string) => after(key)[0] ?? null;
	const identity = after("identify");
	const field = (pattern: RegExp) => pattern.exec(identity.join("\n"))?.[1] ?? null;
	const architecture = field(/Device Architecture:\s*(\S+)/);
	const [link, driver, device] = [first("link"), first("driver"), first("device")];
	return {
		// A device file means the steps before it work, whatever this kernel's `/sys` calls them.
		fault:
			device !== null
				? architecture === null
					? "answer"
					: null
				: link === null
					? "link"
					: driver === null
						? "driver"
						: "device",
		hat: first("hat"),
		link,
		driver,
		device,
		users: after("user").flatMap((user) => {
			const match = /^(\d+)\s+(.+)$/.exec(user);
			return match === null ? [] : [{ pid: Number(match[1]), command: nameOf(match[2]!) }];
		}),
		architecture,
		firmware: field(/Firmware Version:\s*([^\s(]+)/),
		runtime: /(\d+\.\d+\.\d+)/.exec(first("runtime") ?? "")?.[1] ?? null,
		error: device === null || architecture !== null ? null : (identity.at(-1) ?? "hailortcli said nothing"),
	};
}
