// Asking a Raspberry Pi for its Hailo chip: the command, and its answer read. Pure.
import { CHIP_READER } from "../camera-program.ts";
import { nameOf } from "../parse.ts";
import type { Chip } from "./schema.ts";

/**
 * The way from the board to the chip, step by step, from `/proc` and `/sys` (1e60 is Hailo's PCI vendor id): the HAT's ID
 * chip, the PCIe link, the driver, its device file (`/dev/hailo0`, or `/dev/h1x-0` for a Hailo-10H from HailoRT 5.5 on),
 * who holds it, what the chip calls itself, and how full its own memory is (a Hailo-10H's; it answers while a program
 * uses it too; `Device()` needs a name, or HailoRT lets it go before the question).
 */
export const CHIP_COMMAND = `
echo "hat $(cat /proc/device-tree/hat*/product 2>/dev/null | tr '\\0' ';' | sed 's/;$//; s/;/; /g')"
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
for pid in $(fuser "$device" 2>/dev/null); do
  case "$(ps -o args= -p "$pid")" in '' | *${CHIP_READER}*) continue ;; esac
  echo "user $(ps -o pid=,args= -p "$pid" | cut -c1-200)"
done
timeout 8 hailortcli fw-control identify 2>&1 | sed 's/^/identify /'
HAILORT_LOGGER_PATH=NONE timeout 8 python3 -c '
from hailo_platform import Device
device = Device()
stats = device.control.query_performance_stats()
print("memory", stats.ram_size_used, stats.ram_size_total)' 2>/dev/null
true
`;

export function chipOf(stdout: string): Chip {
	const lines = stdout.split("\n");
	const after = (key: string) =>
		lines.flatMap((line) => (line.startsWith(`${key} `) ? line.slice(key.length + 1).trim() || [] : []));
	const first = (key: string) => after(key)[0] ?? null;
	const identity = after("identify");
	const field = (pattern: RegExp) => pattern.exec(identity.join("\n"))?.[1] ?? null;
	const architecture = field(/Device Architecture:\s*(\S+)/);
	// In KiB; -1 where the chip couldn't tell.
	const memory = /^(\d+) (\d+)$/.exec(first("memory") ?? "");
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
		memory: memory === null ? null : { used: Number(memory[1]) * 1024, total: Number(memory[2]) * 1024 },
		error: device === null || architecture !== null ? null : (identity.at(-1) ?? "hailortcli said nothing"),
	};
}
