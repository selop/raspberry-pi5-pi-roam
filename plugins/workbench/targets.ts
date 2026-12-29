// Where each part leads: the things of its plugins the reader may open, nearest first, or the make of one that is missing.
import { type AnyKind, mayMake, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useSelection, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { depth } from "../hailo-depth/contract.ts";
import { detection } from "../hailo-detection/contract.ts";
import { pose } from "../hailo-pose/contract.ts";
import { segmentation } from "../hailo-segmentation/contract.ts";
import { PiKind } from "../raspi/contract.ts";
import { PipelineKind } from "../speech/contract.ts";
import { Hardware } from "./contract.ts";
import type { Part } from "./hardware.ts";

type Case = "monitor" | "detection" | "pose" | "segmentation" | "depth" | "speech";

export const KINDS = {
	monitor: PiKind,
	detection: detection.Kind,
	pose: pose.Kind,
	segmentation: segmentation.Kind,
	depth: depth.Kind,
	speech: PipelineKind,
} as const;

/** The plugins behind each part; pressed, a part with one opens it, one with more asks which. */
const BEHIND: Readonly<Record<Part, readonly Case[]>> = {
	pi: ["monitor"],
	cooler: ["monitor"],
	supply: ["monitor"],
	camera: ["detection"],
	microphone: ["speech"],
	display: ["monitor"],
	hat: ["detection", "pose", "segmentation", "depth"],
};

export type Found = { readonly workspace: WorkspaceId; readonly thing: ThingId; readonly name: string };
export type Target = { readonly of: Case } & (
	| { readonly kind: "open"; readonly found: Found }
	| { readonly kind: "make"; readonly make: AnyKind }
	| { readonly kind: "none" }
);

const MAKES = ["makes"] as const;

/** The targets of every part as seen from `place`; `undefined` while the lists load. */
export function useTargets(place: WorkspaceId): Readonly<Record<Part, readonly Target[]>> | undefined {
	const near = useThings(place);
	const below = useSelection(Hardware, { workspace: place });
	const held = useWorkspace(place, MAKES);
	const makes = held.kind === "ready" ? held.held.data.makes : undefined;
	return useMemo(() => {
		if (near.kind === "loading" || below.kind === "loading") return undefined;
		const found = new Map<string, Found[]>();
		const add = (kind: string, row: Found) => {
			const rows = found.get(kind) ?? [];
			if (rows.every(({ thing }) => thing !== row.thing)) found.set(kind, [...rows, row]);
		};
		// The place's own list has the nearest last.
		if (near.kind === "ready")
			for (const { kind, thing, name } of [...near.rows].reverse()) add(kind, { workspace: place, thing, name });
		if (below.kind === "ready")
			for (const { kind, row, parent, name } of below.rows) add(kind, { workspace: parent, thing: row, name });
		const targets = (of: Case): Target[] => {
			const kind = KINDS[of];
			const rows = found.get(kind.name) ?? [];
			if (rows.length > 0) return rows.map((each) => ({ of, kind: "open", found: each }));
			return [makes !== undefined && mayMake(makes, kind) ? { of, kind: "make", make: kind } : { of, kind: "none" }];
		};
		return {
			pi: BEHIND.pi.flatMap(targets),
			hat: BEHIND.hat.flatMap(targets),
			cooler: BEHIND.cooler.flatMap(targets),
			supply: BEHIND.supply.flatMap(targets),
			camera: BEHIND.camera.flatMap(targets),
			microphone: BEHIND.microphone.flatMap(targets),
			display: BEHIND.display.flatMap(targets),
		};
	}, [place, near, below, makes]);
}
