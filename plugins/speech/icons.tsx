// The stages' icons that `/v1/web`'s set lacks, drawn on its 24-unit grid.
type IconProps = { readonly size?: number };

const icon = (d: string) =>
	function StageIcon({ size = 20 }: IconProps) {
		return (
			<svg
				aria-hidden="true"
				fill="none"
				height={size}
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.8}
				viewBox="0 0 24 24"
				width={size}
			>
				<path d={d} />
			</svg>
		);
	};

export const MicIcon = icon("M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6");
export const HeardIcon = icon("M3 9v6M7 6v12M11 9v6M15 7h6M18 7v11");
export const VoiceIcon = icon("M3 7h6M6 7v11M13 9v6M17 6v12M21 9v6");
export const SpeakerIcon = icon("M4 9v6h4l5 4V5L8 9H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11");
