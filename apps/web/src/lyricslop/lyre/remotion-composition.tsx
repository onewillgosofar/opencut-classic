/**
 * Lyre Remotion Composition
 * 
 * Simplified composition for agent-operated rendering.
 * Takes a LyricDocument + footage and produces a vertical promo video.
 */

import {
	AbsoluteFill,
	Audio,
	Loop,
	OffthreadVideo,
	Sequence,
	useVideoConfig,
} from "remotion";
import type { LyreRenderProps } from "./contracts";

function Caption({ cue }: { cue: LyreRenderProps["lyrics"][number] }) {
	const { height } = useVideoConfig();
	const fontSize = cue.fontSize * (height / 90);
	
	return (
		<AbsoluteFill
			style={{
				alignItems: "center",
				justifyContent: "center",
				pointerEvents: "none",
			}}
		>
			<div
				style={{
					color: cue.color,
					fontFamily: `"${cue.fontFamily}", Arial, sans-serif`,
					fontSize,
					fontWeight: cue.fontWeight,
					lineHeight: 1.1,
					maxWidth: "88%",
					opacity: cue.opacity,
					textAlign: "center",
					transform: `translate(${cue.positionX}px, ${cue.positionY}px) scale(${cue.scaleX}, ${cue.scaleY}) rotate(${cue.rotate}deg)`,
					WebkitTextStroke: `${cue.outlineWidth}px ${cue.outlineColor}`,
					paintOrder: "stroke fill",
				}}
			>
				{cue.text}
			</div>
		</AbsoluteFill>
	);
}

export function LyreComposition({
	videoUrl,
	audioUrl,
	lyrics,
	footageDurationInFrames,
	audioTrimBeforeInFrames = 0,
}: LyreRenderProps & {
	footageDurationInFrames: number;
	audioTrimBeforeInFrames?: number;
}) {
	const { durationInFrames, fps } = useVideoConfig();
	
	return (
		<AbsoluteFill className="bg-black">
			{/* Looped footage background */}
			<Loop durationInFrames={Math.max(1, footageDurationInFrames)}>
				<OffthreadVideo
					src={videoUrl}
					muted
					style={{ height: "100%", objectFit: "cover", width: "100%" }}
				/>
			</Loop>
			
			{/* Song audio */}
			<Audio src={audioUrl} trimBefore={Math.max(0, audioTrimBeforeInFrames)} />
			
			{/* Timed lyric cues */}
			{lyrics.map((cue, index) => {
				const from = Math.max(0, Math.round(cue.startInSeconds * fps));
				const duration = Math.max(
					1,
					Math.min(
						durationInFrames - from,
						Math.round((cue.endInSeconds - cue.startInSeconds) * fps),
					),
				);
				
				return (
					<Sequence
						key={`${cue.startInSeconds}-${index}`}
						from={from}
						durationInFrames={duration}
					>
						<Caption cue={cue} />
					</Sequence>
				);
			})}
		</AbsoluteFill>
	);
}
