// The way to the scene from anywhere: a link in the window's title bar, on every page, to the start screen of the project
// the hardware is in, with how the Raspberry Pi is doing.
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import {
	homePath,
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
import { WAY } from "./bar.tsx";
import { Hardware } from "./contract.ts";
import { healthOf } from "./health.ts";
import { messages } from "./messages.ts";
import { Raspberry } from "./raspberry.tsx";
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
		<TitleBarItem id={WAY}>
			<a className={styles.way} data-workbench-way="" href={href} title={t("scene")}>
				<Raspberry size={20} />
				{watched === undefined ? (
					<span className={styles.name}>{t("hardware")}</span>
				) : (
					<Watched pi={watched.row as PiId} workspace={watched.parent} />
				)}
			</a>
		</TitleBarItem>
	);
}

/** Which model the Raspberry Pi is, and how it is doing right now, as far as that is known. */
function Watched({ workspace, pi }: { readonly workspace: WorkspaceId; readonly pi: PiId }) {
	const { t } = useMessages(messages);
	const hold = useThing(PiKind, workspace, pi, HEALTH);
	const { now, settings } = hold.kind === "ready" ? hold.held.data : {};
	const health = now === undefined ? undefined : healthOf(now, settings?.hot ?? HOT_DEFAULT);
	// `Raspberry Pi 5 Model B Rev 1.1`, without what tells one of a kind from another.
	const model = now?.snapshot?.model.replace(/ (?:Model|Rev) .*$/, "") || t("pi");
	return (
		<>
			<span className={styles.name}>{model}</span>
			{health === undefined ? null : (
				<span className={styles.health} data-level={health.level}>
					{typeof health.says === "number" ? t("degrees", String(health.says)) : t(health.says)}
				</span>
			)}
		</>
	);
}

/** The project `place` is in: itself, or the nearest above it (hardware may live in a session). */
function useProject(place: WorkspaceId | undefined): WorkspaceId | undefined {
	const located = useLocate(place === undefined ? undefined : { kind: "workspace", workspace: place });
	if (located.kind !== "ready") return undefined;
	return located.path.findLast(({ kind }) => kind === Project.name)?.workspace;
}
