// The way to the scene from anywhere: a link in the window's title bar, on every page, to the start screen of the project
// the hardware is in.
import { ButtonLink } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import {
	homePath,
	MemoryIcon,
	useLinkHref,
	useLinks,
	useLocate,
	useMessages,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { PiKind } from "../raspi/contract.ts";
import { Hardware } from "./contract.ts";
import { messages } from "./messages.ts";
import { workbenchPlugin } from "./plugin.ts";

const INFO = ["info"] as const;

/** The page's hold: the link, once it is known where Pi itself is. */
export function WayHereHold() {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	return pi.kind === "ready" ? <WayHere pi={pi.held.data.info.workspace} /> : null;
}

function WayHere({ pi }: { readonly pi: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const linkHref = useLinkHref();
	const project = useProject(pi);
	// Hardware in no project, or none yet: the start screen at Pi itself.
	const href =
		project === undefined
			? linkHref(homePath(["~new", pi], CodingApp))
			: links.href({ kind: "workspace", workspace: project }, { kind: "app", app: CodingApp });
	return (
		<TitleBarItem id={workbenchPlugin.id("way-here")}>
			<ButtonLink
				data-workbench-way=""
				density="compact"
				hierarchy="tertiary"
				href={href}
				iconStart={<MemoryIcon />}
			>
				{t("hardware")}
			</ButtonLink>
		</TitleBarItem>
	);
}

/** The project the newest monitored Raspberry Pi is in, else the newest camera's; it may live in one of its sessions. */
function useProject(pi: WorkspaceId): WorkspaceId | undefined {
	const hardware = useSelection(Hardware, { workspace: pi });
	const rows = hardware.kind === "ready" ? hardware.rows : [];
	const place = (rows.find(({ kind }) => kind === PiKind.name) ?? rows[0])?.parent;
	const located = useLocate(place === undefined ? undefined : { kind: "workspace", workspace: place });
	if (located.kind !== "ready") return undefined;
	return located.path.findLast(({ kind }) => kind === Project.name)?.workspace;
}
