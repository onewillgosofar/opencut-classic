import type {
	SceneTracks,
	TextElement,
	TimelineElement,
	TimelineTrack,
} from "@/timeline";
import type { MediaAsset } from "@/media/types";
import { RootNode } from "./nodes/root-node";
import { VideoNode } from "./nodes/video-node";
import { ImageNode } from "./nodes/image-node";
import { TextNode } from "./nodes/text-node";
import { StickerNode } from "./nodes/sticker-node";
import { GraphicNode } from "./nodes/graphic-node";
import { ColorNode } from "./nodes/color-node";
import { BlurBackgroundNode } from "./nodes/blur-background-node";
import { EffectLayerNode } from "./nodes/effect-layer-node";
import type { AnyBaseNode } from "./nodes/base-node";
import type { TBackground, TCanvasSize } from "@/project/types";
import { DEFAULT_BACKGROUND_BLUR_INTENSITY } from "@/background/blur";
import {
	buildTransformFromParams,
	readBlendModeFromParams,
	readOpacityFromParams,
} from "@/rendering";
import {
	addMediaTime,
	mediaTimeFromSeconds,
	subMediaTime,
	ZERO_MEDIA_TIME,
} from "@/wasm";

const PREVIEW_MAX_IMAGE_SIZE = 2048;

function getVisibleSortedElements({ track }: { track: TimelineTrack }) {
	return track.elements
		.filter((element) => !("hidden" in element && element.hidden))
		.slice()
		.sort((a, b) => {
			if (a.startTime !== b.startTime) return a.startTime - b.startTime;
			return a.id.localeCompare(b.id);
		});
}

function getCueText({ element }: { element: TextElement }): string {
	const content = element.params.content;
	const source = typeof content === "string" ? content : element.name;
	const withoutPunctuation =
		element.lyricslop?.showPunctuation === false
			? source
					.replace(/\p{P}+/gu, "")
					.replace(/\s{2,}/g, " ")
					.trim()
			: source;

	switch (element.lyricslop?.formatting) {
		case "lowercase":
			return withoutPunctuation.toLocaleLowerCase();
		case "uppercase":
			return withoutPunctuation.toLocaleUpperCase();
		default:
			return withoutPunctuation;
	}
}

function splitCueLines({ cues }: { cues: TextElement[] }): TextElement[][] {
	if (cues.every((cue) => cue.lyricslop?.lineId)) {
		return cues.reduce<TextElement[][]>((lines, cue) => {
			const currentLine = lines.at(-1);
			if (
				!currentLine ||
				currentLine[0]?.lyricslop?.lineId !== cue.lyricslop?.lineId
			) {
				lines.push([cue]);
			} else {
				currentLine.push(cue);
			}
			return lines;
		}, []);
	}

	// Older local projects did not persist source line IDs. A meaningful vocal
	// pause is still a better line boundary than blindly merging the whole song.
	return cues.reduce<TextElement[][]>((lines, cue) => {
		const currentLine = lines.at(-1);
		const previousCue = currentLine?.at(-1);
		const pause = previousCue
			? subMediaTime({
					a: cue.startTime,
					b: addMediaTime({
						a: previousCue.startTime,
						b: previousCue.duration,
					}),
				})
			: ZERO_MEDIA_TIME;
		if (!currentLine || pause > mediaTimeFromSeconds({ seconds: 0.45 })) {
			lines.push([cue]);
		} else {
			currentLine.push(cue);
		}
		return lines;
	}, []);
}

function buildLyricDisplayElements({
	elements,
}: {
	elements: TimelineElement[];
}): TimelineElement[] {
	const cues = elements.filter(
		(element): element is TextElement =>
			element.type === "text" && element.lyricslop?.role === "cue",
	);
	if (cues.length === 0) return elements;

	const display = cues[0]?.lyricslop?.display ?? {
		mode: "words" as const,
		wordsPerDisplay: 1,
	};
	const groups = splitCueLines({ cues }).flatMap((line) => {
		if (display.mode === "line") return [line];
		const wordsPerDisplay = Math.max(1, display.wordsPerDisplay ?? 1);
		const chunks: TextElement[][] = [];
		for (let index = 0; index < line.length; index += wordsPerDisplay) {
			chunks.push(line.slice(index, index + wordsPerDisplay));
		}
		return chunks;
	});
	const cueIds = new Set(cues.map((cue) => cue.id));
	const displayCues = groups.flatMap((group) => {
		const first = group[0];
		const last = group.at(-1);
		if (!first || !last) return [];
		return [
			{
				...first,
				duration: subMediaTime({
					a: addMediaTime({ a: last.startTime, b: last.duration }),
					b: first.startTime,
				}),
				params: {
					...first.params,
					content: group.map((cue) => getCueText({ element: cue })).join(" "),
				},
			},
		];
	});

	return [
		...elements.filter((element) => !cueIds.has(element.id)),
		...displayCues,
	]
		.slice()
		.sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
}

function buildTrackNodes({
	tracks,
	mediaMap,
	canvasSize,
	isPreview,
}: {
	tracks: TimelineTrack[];
	mediaMap: Map<string, MediaAsset>;
	canvasSize: TCanvasSize;
	isPreview?: boolean;
}): AnyBaseNode[] {
	const nodes: AnyBaseNode[] = [];

	for (const track of tracks) {
		const elements = buildLyricDisplayElements({
			elements: getVisibleSortedElements({ track }),
		});

		for (const element of elements) {
			if (element.type === "effect") {
				nodes.push(
					new EffectLayerNode({
						effectType: element.effectType,
						effectParams: element.params,
						timeOffset: element.startTime,
						duration: element.duration,
					}),
				);
				continue;
			}

			if (element.type === "video" || element.type === "image") {
				const mediaAsset = mediaMap.get(element.mediaId);
				if (!mediaAsset?.file || !mediaAsset?.url) {
					continue;
				}

				if (element.type === "video" && mediaAsset.type === "video") {
					nodes.push(
						new VideoNode({
							mediaId: mediaAsset.id,
							url: mediaAsset.url,
							file: mediaAsset.file,
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							retime: element.retime,
							transform: buildTransformFromParams({ params: element.params }),
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
						}),
					);
				}
				if (element.type === "image" && mediaAsset.type === "image") {
					nodes.push(
						new ImageNode({
							url: mediaAsset.url,
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							transform: buildTransformFromParams({ params: element.params }),
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
							...(isPreview && {
								maxSourceSize: PREVIEW_MAX_IMAGE_SIZE,
							}),
						}),
					);
				}
			}

			if (element.type === "text") {
				nodes.push(
					new TextNode({
						...element,
						transform: buildTransformFromParams({ params: element.params }),
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						canvasCenter: { x: canvasSize.width / 2, y: canvasSize.height / 2 },
						canvasHeight: canvasSize.height,
						textBaseline: "middle",
						effects: element.effects ?? [],
					}),
				);
			}

			if (element.type === "sticker") {
				nodes.push(
					new StickerNode({
						stickerId: element.stickerId,
						intrinsicWidth: element.intrinsicWidth,
						intrinsicHeight: element.intrinsicHeight,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
					}),
				);
			}

			if (element.type === "graphic") {
				nodes.push(
					new GraphicNode({
						definitionId: element.definitionId,
						params: element.params,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
						masks: element.masks ?? [],
					}),
				);
			}
		}
	}

	return nodes;
}

function buildBlurBackgroundNodes({
	track,
	mediaMap,
	blurIntensity,
}: {
	track: TimelineTrack | undefined;
	mediaMap: Map<string, MediaAsset>;
	blurIntensity: number;
}): AnyBaseNode[] {
	if (!track) {
		return [];
	}

	const nodes: AnyBaseNode[] = [];
	const elements = getVisibleSortedElements({ track });

	for (const element of elements) {
		if (element.type !== "video" && element.type !== "image") {
			continue;
		}

		const mediaAsset = mediaMap.get(element.mediaId);
		if (
			!mediaAsset?.file ||
			!mediaAsset?.url ||
			(mediaAsset.type !== "video" && mediaAsset.type !== "image")
		) {
			continue;
		}

		nodes.push(
			new BlurBackgroundNode({
				mediaId: mediaAsset.id,
				url: mediaAsset.url,
				file: mediaAsset.file,
				mediaType: mediaAsset.type,
				duration: element.duration,
				timeOffset: element.startTime,
				trimStart: element.trimStart,
				trimEnd: element.trimEnd,
				retime: element.type === "video" ? element.retime : undefined,
				blurIntensity,
			}),
		);
	}

	return nodes;
}

export type BuildSceneParams = {
	canvasSize: TCanvasSize;
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
	background: TBackground;
	isPreview?: boolean;
};

export function buildScene({
	canvasSize,
	tracks,
	mediaAssets,
	duration,
	background,
	isPreview,
}: BuildSceneParams) {
	const rootNode = new RootNode({ duration });
	const mediaMap = new Map(mediaAssets.map((m) => [m.id, m]));

	const visibleTracks = [
		...tracks.overlay.filter((track) => !("hidden" in track && track.hidden)),
		...(!tracks.main.hidden ? [tracks.main] : []),
	];
	const orderedTracksBottomToTop = visibleTracks.slice().reverse();
	const mainTrack = tracks.main.hidden ? undefined : tracks.main;

	const allNodes = buildTrackNodes({
		tracks: orderedTracksBottomToTop,
		mediaMap,
		canvasSize,
		isPreview,
	});

	if (background.type === "blur") {
		const blurNodes = buildBlurBackgroundNodes({
			track: mainTrack,
			mediaMap,
			blurIntensity:
				background.blurIntensity ?? DEFAULT_BACKGROUND_BLUR_INTENSITY,
		});
		for (const node of blurNodes) {
			rootNode.add(node);
		}
	} else if (
		background.type === "color" &&
		background.color !== "transparent"
	) {
		rootNode.add(new ColorNode({ color: background.color }));
	}

	for (const node of allNodes) {
		rootNode.add(node);
	}

	return rootNode;
}
