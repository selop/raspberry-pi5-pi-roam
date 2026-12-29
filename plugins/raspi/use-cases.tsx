// The camera program's use cases on the monitor, each with its switch: the four are one program, so they switch one at a time.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useState } from "react";
import type { PiId, Task } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pi-view.module.css";
import { UseCaseSwitch } from "./sight/switch.tsx";

const TASKS = ["detection", "pose", "segmentation", "depth"] as const satisfies readonly Task[];

type Props = { readonly workspace: WorkspaceId; readonly pi: PiId };

export function UseCases({ workspace, pi }: Props) {
	const { t } = useMessages(messages);
	const [busy, setBusy] = useState<Task>();
	return (
		<ul className={styles.list}>
			{TASKS.map((task) => (
				<UseCase
					busy={busy}
					key={task}
					name={t(task)}
					pi={pi}
					setBusy={setBusy}
					task={task}
					workspace={workspace}
				/>
			))}
		</ul>
	);
}

type UseCaseProps = Props & {
	readonly task: Task;
	readonly name: string;
	readonly busy: Task | undefined;
	readonly setBusy: (change: (busy: Task | undefined) => Task | undefined) => void;
};

function UseCase({ workspace, pi, task, name, busy, setBusy }: UseCaseProps) {
	const onBusy = useCallback(
		(now: boolean) => setBusy((before) => (now ? task : before === task ? undefined : before)),
		[task, setBusy],
	);
	return (
		<li aria-label={name} className={styles.useCase}>
			<span>{name}</span>
			<UseCaseSwitch
				locked={busy !== undefined && busy !== task}
				onBusy={onBusy}
				pi={pi}
				task={task}
				workspace={workspace}
			/>
		</li>
	);
}
