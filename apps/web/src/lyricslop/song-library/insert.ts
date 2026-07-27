import type { EditorCore } from "@/core";
import {
	AddTrackCommand,
	BatchCommand,
	DeleteElementsCommand,
	InsertElementCommand,
	RemoveTrackCommand,
} from "@/commands";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { buildSubtitleTextElement } from "@/subtitles/build-subtitle-text-element";
import { mediaTimeFromSeconds } from "@/wasm";
import { generateUUID } from "@/utils/id";
import type { MediaAsset } from "@/media/types";
import type { LyricSong, LyricSongLine, LyricSongSection } from "./contracts";
import { getLyricPreset, type LyricPreset } from "./presets";
import type { LyricSongRange } from "./structure";

function getArtistWords({ text }: { text: string }): string[] {
	return text.trim().split(/\s+/).filter(Boolean);
}

export function buildWordCuesForLine({
	song,
	line,
}: {
	song: LyricSong;
	line: LyricSongLine;
}): Array<{ id: string; text: string; startMs: number; endMs: number }> {
	const sourceWords = line.wordIds
		.map((id) => song.words.find((word) => word.id === id))
		.filter((word): word is NonNullable<typeof word> => Boolean(word));
	const artistWords = getArtistWords({ text: line.text });
	if (sourceWords.length === 0 || artistWords.length === 0) return [];

	if (sourceWords.length === artistWords.length) {
		return sourceWords.map((word, index) => ({
			id: word.id,
			text: artistWords[index],
			startMs: word.startMs,
			endMs: word.endMs,
		}));
	}

	// An artist may correct spelling or swap words after transcription. If the
	// count differs, preserve their text and distribute it only inside the known
	// ElevenLabs line range instead of creating misleading out-of-range timings.
	const startMs = sourceWords[0].startMs;
	const endMs = sourceWords[sourceWords.length - 1].endMs;
	const durationMs = Math.max(artistWords.length * 40, endMs - startMs);
	return artistWords.map((text, index) => ({
		id: `${line.id}:${index}`,
		text,
		startMs: Math.round(startMs + (durationMs * index) / artistWords.length),
		endMs: Math.round(
			startMs + (durationMs * (index + 1)) / artistWords.length,
		),
	}));
}

function sectionForLine({
	song,
	line,
}: {
	song: LyricSong;
	line: LyricSongLine;
}): LyricSongSection | undefined {
	const index = song.lines.findIndex((candidate) => candidate.id === line.id);
	return song.sections.find((section) => {
		const start = song.lines.findIndex(
			(candidate) => candidate.id === section.startLineId,
		);
		const end = song.lines.findIndex(
			(candidate) => candidate.id === section.endLineId,
		);
		return start !== -1 && end !== -1 && index >= start && index <= end;
	});
}

export function insertLyricSongIntoTimeline({
	editor,
	song,
	mediaAsset,
	replaceExistingLyricTimeline = false,
}: {
	editor: EditorCore;
	song: LyricSong;
	mediaAsset: MediaAsset;
	replaceExistingLyricTimeline?: boolean;
}): void {
	insertLyricSongRangeIntoTimeline({
		editor,
		song,
		mediaAsset,
		range: { startMs: 0, endMs: song.durationMs },
		preset: getLyricPreset({ id: "tiktok-default" }),
		replaceExistingLyricTimeline,
	});
}

export function insertLyricSongRangeIntoTimeline({
	editor,
	song,
	mediaAsset,
	range,
	preset,
	replaceExistingLyricTimeline = false,
}: {
	editor: EditorCore;
	song: LyricSong;
	mediaAsset: MediaAsset;
	range: LyricSongRange;
	preset: LyricPreset;
	replaceExistingLyricTimeline?: boolean;
}): { instanceId: string; textTrackId: string; audioTrackId: string } {
	const startMs = Math.max(0, Math.min(range.startMs, song.durationMs));
	const endMs = Math.max(startMs + 40, Math.min(range.endMs, song.durationMs));
	const instanceId = generateUUID();
	const textTrack = new AddTrackCommand({
		type: "text",
		index: 0,
		name: "Lyrics",
	});
	const audioTrack = new AddTrackCommand({
		type: "audio",
		name: "Song audio",
	});
	const canvasSize = editor.project.getActive().settings.canvasSize;
	const sourceDuration = mediaTimeFromSeconds({
		seconds: song.durationMs / 1000,
	});
	const audioElement = {
		...buildElementFromMedia({
			mediaId: mediaAsset.id,
			mediaType: "audio",
			name: `${song.name} — Song audio`,
			duration: mediaTimeFromSeconds({ seconds: (endMs - startMs) / 1000 }),
			startTime: mediaTimeFromSeconds({ seconds: 0 }),
		}),
		trimStart: mediaTimeFromSeconds({ seconds: startMs / 1000 }),
		trimEnd: mediaTimeFromSeconds({
			seconds: Math.max(0, (song.durationMs - endMs) / 1000),
		}),
		sourceDuration,
		lyricslop: {
			masterId: song.id,
			masterVersion: song.masterVersion,
			instanceId,
			role: "audio" as const,
		},
	};
	const existingLyricTimeline = replaceExistingLyricTimeline
		? getExistingLyricTimelineElements({ editor })
		: { elements: [], trackIds: [] };
	const commands = [
		...(existingLyricTimeline.elements.length > 0
			? [
					new DeleteElementsCommand({
						elements: existingLyricTimeline.elements,
					}),
				]
			: []),
		...existingLyricTimeline.trackIds.map(
			(trackId) => new RemoveTrackCommand(trackId),
		),
		textTrack,
		audioTrack,
		new InsertElementCommand({
			placement: { mode: "explicit", trackId: audioTrack.getTrackId() },
			element: audioElement,
		}),
		...song.lines.flatMap((line, lineIndex) => {
			const words = buildWordCuesForLine({ song, line }).filter(
				(word) => word.startMs >= startMs && word.endMs <= endMs,
			);
			if (words.length === 0) return [];
			const section = sectionForLine({ song, line });
			return words.map((word, wordIndex) => {
				const cue = buildSubtitleTextElement({
					index: lineIndex * 100 + wordIndex,
					canvasSize,
					caption: {
						text: word.text,
						startTime: (word.startMs - startMs) / 1000,
						duration: Math.max(0.04, (word.endMs - word.startMs) / 1000),
						style: {
							fontFamily: preset.style.fontFamily,
							fontSize: preset.style.fontSize,
							fontWeight: preset.style.fontWeight,
							color: preset.style.color,
							placement: {
								verticalAlign: preset.style.verticalAlign,
								marginVerticalRatio: preset.style.marginVerticalRatio,
							},
						},
					},
				});
				return new InsertElementCommand({
					placement: { mode: "explicit", trackId: textTrack.getTrackId() },
					element: {
						...cue,
						params: {
							...cue.params,
							fontFamily: preset.style.fontFamily,
							fontSize: preset.style.fontSize,
							color: preset.style.color,
							outlineColor: preset.style.outlineColor,
							outlineWidth: preset.style.outlineWidth,
						},
						name: section ? `${section.name}: ${word.text}` : word.text,
						lyricslop: {
							masterId: song.id,
							masterVersion: song.masterVersion,
							instanceId,
							role: "cue" as const,
							lineId: line.id,
							display: preset.display,
							formatting: preset.formatting,
							showPunctuation: preset.showPunctuation,
							...(section
								? {
										sectionId: section.id,
										sectionName: section.name,
										sectionColor: section.color,
									}
								: {}),
						},
					},
				});
			});
		}),
	];
	editor.command.execute({ command: new BatchCommand(commands) });
	return {
		instanceId,
		textTrackId: textTrack.getTrackId(),
		audioTrackId: audioTrack.getTrackId(),
	};
}

function getExistingLyricTimelineElements({ editor }: { editor: EditorCore }) {
	const tracks = editor.scenes.getActiveScene().tracks;
	const mediaAssets = editor.media.getAssets();
	const refs: { trackId: string; elementId: string }[] = [];
	const trackIds: string[] = [];
	for (const track of tracks.overlay) {
		const isLegacyCaptionTrack =
			track.type === "text" &&
			track.elements.length > 0 &&
			track.elements.every((element) => element.name.startsWith("Caption"));
		const isLinkedCueTrack =
			track.type === "text" &&
			track.elements.length > 0 &&
			track.elements.every((element) => element.lyricslop?.role === "cue");
		if (isLegacyCaptionTrack || isLinkedCueTrack) {
			trackIds.push(track.id);
			continue;
		}
		for (const element of track.elements) {
			if (element.lyricslop) {
				refs.push({ trackId: track.id, elementId: element.id });
			}
		}
	}
	for (const track of tracks.audio) {
		const matchingElements = track.elements.filter((element) => {
			const mediaName =
				element.sourceType === "upload"
					? mediaAssets.find((asset) => asset.id === element.mediaId)?.file.name
					: undefined;
			return (
				element.lyricslop ||
				mediaName?.includes("-isolated") ||
				element.name.includes("-isolated")
			);
		});
		if (
			matchingElements.length > 0 &&
			matchingElements.length === track.elements.length
		) {
			trackIds.push(track.id);
			continue;
		}
		for (const element of track.elements) {
			const mediaName =
				element.sourceType === "upload"
					? mediaAssets.find((asset) => asset.id === element.mediaId)?.file.name
					: undefined;
			if (
				element.lyricslop ||
				mediaName?.includes("-isolated") ||
				element.name.includes("-isolated")
			) {
				refs.push({ trackId: track.id, elementId: element.id });
			}
		}
	}
	return { elements: refs, trackIds };
}
