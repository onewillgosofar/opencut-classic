import { Composition } from "remotion";
import type { AnyZodObject } from "remotion";
import { LyricslopRender } from "./composition";
import type { RemotionRenderProps } from "@/lyricslop/render/contracts";

type LyricslopCompositionProps = RemotionRenderProps & {
	footageDurationInFrames: number;
	audioTrimBeforeInFrames: number;
};

const defaultProps: LyricslopCompositionProps = {
	width: 1080,
	height: 1920,
	fps: 30,
	durationInFrames: 30,
	videoUrl: "",
	audioUrl: "",
	lyrics: [],
	footageDurationInFrames: 30,
	audioTrimBeforeInFrames: 0,
};

export function RemotionRoot() {
	return (
		<Composition<AnyZodObject, LyricslopCompositionProps>
			id="lyricslop-render"
			component={LyricslopRender}
			width={1080}
			height={1920}
			fps={30}
			durationInFrames={30}
			defaultProps={defaultProps}
			calculateMetadata={({ props }) => ({
				width: props.width,
				height: props.height,
				fps: props.fps,
				durationInFrames: props.durationInFrames,
			})}
		/>
	);
}
