/**
 * Lyre Remotion Root
 * 
 * Entry point for the Lyre Remotion bundle.
 */

import { Composition } from "remotion";
import { LyreComposition } from "./remotion-composition";
import type { LyreRenderProps } from "./contracts";

export const RemotionRoot: React.FC = () => {
	return (
		<>
			<Composition
				id="lyre-render"
				component={LyreComposition}
				durationInFrames={300} // Default, overridden by inputProps
				fps={30}
				width={1080}
				height={1920}
				defaultProps={{
					videoUrl: "",
					audioUrl: "",
					lyrics: [],
					footageDurationInFrames: 300,
					audioTrimBeforeInFrames: 0,
				} satisfies LyreRenderProps & {
					footageDurationInFrames: number;
					audioTrimBeforeInFrames: number;
				}}
			/>
		</>
	);
};
