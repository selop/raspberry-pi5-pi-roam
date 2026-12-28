// What is stored, one row per Pi: the place it was made in, its settings and its newest alarms.
import {
	arr,
	eq,
	type FacetHost,
	json,
	method,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ALARMS_MAX, Alarm, PiId, Settings } from "./contract.ts";
import { raspiPlugin } from "./plugin.ts";

const Rows = raspiPlugin.table("pis", {
	version: 1,
	columns: {
		pi: str<PiId>(),
		workspace: WorkspaceId,
		settings: json(Settings, { version: 1 }),
		alarms: json(arr(Alarm), { version: 1 }),
	},
	key: ["pi"],
});

const Row = obj({ pi: PiId, workspace: WorkspaceId, settings: Settings, alarms: arr(Alarm) });

export const PiStore = raspiPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		pis: queries(Row, { all: obj({}), one: obj({ pi: PiId }) }),
		add: method(obj({ pi: PiId, workspace: WorkspaceId, settings: Settings })),
		/** Replaces the settings of a Pi that is still there. */
		setSettings: method(obj({ pi: PiId, settings: Settings })),
		/** Puts alarms in front of the ones kept. */
		addAlarms: method(obj({ pi: PiId, alarms: arr(Alarm) })),
		drop: method(obj({ pi: PiId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PiStore, (_params, self) => {
		const rows = self.table(Rows);
		return {
			pis: self.queries(
				rows,
				{ map: ({ pi, workspace, settings, alarms }) => ({ pi, workspace, settings, alarms }) },
				{
					all: (_args: Record<never, never>) => query(Rows).orderBy((row) => row.pi, "asc"),
					one: ({ pi }: { pi: PiId }) => query(Rows).where((row) => eq(row.pi, pi)),
				},
			),
			add: ({ pi, workspace, settings }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { pi, workspace, settings, alarms: [] });
					return null;
				}, ctx),
			setSettings: ({ pi, settings }, ctx) =>
				self.tx(async (tx) => {
					tx.update(rows, { pi }, { settings });
					return null;
				}, ctx),
			addAlarms: ({ pi, alarms }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { pi });
					if (row !== undefined)
						tx.update(rows, { pi }, { alarms: [...alarms.toReversed(), ...row.alarms].slice(0, ALARMS_MAX) });
					return null;
				}, ctx),
			drop: ({ pi }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { pi });
					return null;
				}, ctx),
		};
	});
}
