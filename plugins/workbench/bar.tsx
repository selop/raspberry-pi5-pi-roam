// The window's title bar with the way to the hardware in its middle; everything else is Pi's own bar.
import type { TitleBarViewProps } from "@earendil-works/pi-roam/v1/web/chrome";
import { workbenchPlugin } from "./plugin.ts";
import styles from "./way-here.module.css";

/** The way's name among the bar's items. */
export const WAY = workbenchPlugin.id("way-here");

/**
 * Pi's bar, the way taken out of its items and put after the title. A phone's bar, and one that lies over an app's own
 * row (a session's tabs in a browser), have no free middle: there it stays an item.
 */
export function CentredBar(model: TitleBarViewProps) {
	const { BuiltIn, form, items, title } = model;
	const way = form === "desktop" ? items.find(({ id }) => id === WAY) : undefined;
	if (way === undefined) return <BuiltIn {...model} />;
	return (
		<BuiltIn
			{...model}
			items={items.filter((item) => item !== way)}
			title={
				<>
					{title}
					<div className={styles.middle}>{way.node}</div>
				</>
			}
		/>
	);
}
