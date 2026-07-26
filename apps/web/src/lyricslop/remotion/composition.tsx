import {
	AbsoluteFill,
	Audio,
	Loop,
	OffthreadVideo,
	Sequence,
	useVideoConfig,
} from "remotion";
import type { RemotionRenderProps } from "@/lyricslop/render/contracts";

function Caption({ cue }: { cue: RemotionRenderProps["lyrics"][number] }) {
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

export function LyricslopRender({
	videoUrl,
	audioUrl,
	lyrics,
	footageDurationInFrames,
	audioTrimBeforeInFrames,
}: RemotionRenderProps & {
	footageDurationInFrames: number;
	audioTrimBeforeInFrames: number;
}) {
	const { durationInFrames, fps } = useVideoConfig();
	return (
		<AbsoluteFill className="bg-black">
			<Loop durationInFrames={Math.max(1, footageDurationInFrames)}>
				<OffthreadVideo
					src={videoUrl}
					muted
					style={{ height: "100%", objectFit: "cover", width: "100%" }}
				/>
			</Loop>
			<Audio src={audioUrl} trimBefore={Math.max(0, audioTrimBeforeInFrames)} />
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
