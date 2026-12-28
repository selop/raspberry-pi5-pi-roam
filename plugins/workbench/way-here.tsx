// The way to the scene from anywhere: a link in the window's title bar, on every page, to the start screen of the project
// the hardware is in, with how the Raspberry Pi is doing.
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
	useThing,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { HOT_DEFAULT, type PiId, PiKind } from "../raspi/contract.ts";
import { Hardware } from "./contract.ts";
import { healthOf } from "./health.ts";
import { messages } from "./messages.ts";
import { workbenchPlugin } from "./plugin.ts";
import styles from "./way-here.module.css";

const INFO = ["info"] as const;
const HEALTH = ["now", "settings"] as const;

/** The page's hold: the link, once it is known where Pi itself is. */
export function WayHereHold() {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	return pi.kind === "ready" ? <WayHere pi={pi.held.data.info.workspace} /> : null;
}

function WayHere({ pi }: { readonly pi: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const linkHref = useLinkHref();
	const hardware = useSelection(Hardware, { workspace: pi });
	const rows = hardware.kind === "ready" ? hardware.rows : [];
	// The newest monitored Raspberry Pi, else the newest camera.
	const watched = rows.find(({ kind }) => kind === PiKind.name);
	const project = useProject((watched ?? rows[0])?.parent);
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
				<span className={styles.name}>{t("hardware")}</span>
				{watched === undefined ? null : <Health pi={watched.row as PiId} workspace={watched.parent} />}
			</ButtonLink>
		</TitleBarItem>
	);
}

/** How the Raspberry Pi is doing right now, after the link's name; nothing while that isn't known. */
function Health({ workspace, pi }: { readonly workspace: WorkspaceId; readonly pi: PiId }) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, HEALTH);
	if (hold.kind !== "ready") return null;
	const { now, settings } = hold.held.data;
	const health = healthOf(now, settings?.hot ?? HOT_DEFAULT);
	if (health === undefined) return null;
	const { level, says } = health;
	return (
		<>
			{" "}
			<span className={styles.health} data-level={level}>
				{typeof says === "number" ? t("degrees", String(says)) : t(says)}
			</span>
		</>
	);
}

/** The project `place` is in: itself, or the nearest above it (hardware may live in a session). */
function useProject(place: WorkspaceId | undefined): WorkspaceId | undefined {
	const located = useLocate(place === undefined ? undefined : { kind: "workspace", workspace: place });
	if (located.kind !== "ready") return undefined;
	return located.path.findLast(({ kind }) => kind === Project.name)?.workspace;
}
