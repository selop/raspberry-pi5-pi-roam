// A raspberry of our own, for the way to the hardware in the title bar. Not Raspberry Pi's logo, which is a trademark.

/** Its beads, from the leaves down: how light a row is, its height, and where each bead stands. */
const ROWS: readonly { readonly fill: string; readonly y: number; readonly xs: readonly number[] }[] = [
	{ fill: "#e0517a", y: 22, xs: [13.6, 24, 34.4] },
	{ fill: "#d63a66", y: 31, xs: [8.9, 19, 29, 39.1] },
	{ fill: "#cb2d5a", y: 40, xs: [13.9, 24, 34.1] },
	{ fill: "#bd2450", y: 48.6, xs: [19, 29] },
];

/** The raspberry, `size` high in CSS pixels. */
export function Raspberry({ size }: { readonly size: number }) {
	return (
		<svg aria-hidden="true" height={size} viewBox="-1 0 50 60" width={(size * 50) / 60}>
			<g transform="rotate(9 24 30)">
				<path
					d="M24 15C36 13.5 46 21 45.5 32C45 44 34 56 24 56C14 56 3 44 2.5 32C2 21 12 13.5 24 15Z"
					fill="#86173a"
				/>
				{ROWS.map(({ fill, y, xs }) =>
					xs.map((x) => <circle cx={x} cy={y} fill={fill} key={`${x} ${y}`} r="4.75" />),
				)}
				<path d="M24 15C19 9 12 8 5 11C9 18 16 20 24 18C32 20 39 18 43 11C36 8 29 9 24 15Z" fill="#4c9a55" />
				<path d="M24 13C19 17 18 23 20 28C24 26 26.5 22 27.5 17Z" fill="#3b8246" />
				<path d="M24 13C27 16 31 21 33 25C35 20 33 15 27 12Z" fill="#5cae64" />
				<path d="M24 15C23.5 10 25 6 28.5 3" fill="none" stroke="#3b8246" strokeLinecap="round" strokeWidth="3" />
			</g>
		</svg>
	);
}
