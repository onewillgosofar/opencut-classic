import {
	sectionColor,
	type LyricSectionKind,
} from "@/lyricslop/song-library/contracts";
import type { TScene, TimelineTrack } from "@/timeline";
import {
	addMediaTime,
	maxMediaTime,
	minMediaTime,
	type MediaTime,
} from "@/wasm";

export type LyricslopSectionRange = {
	id: string;
	sectionId: string;
	instanceId: string;
	name: string;
	color: string;
	isDetached: boolean;
	startTime: MediaTime;
	endTime: MediaTime;
};

const SECTION_LABELS: Record<LyricSectionKind, string> = {
	hook: "Hook",
	verse: "Verse",
	bridge: "Bridge",
	intro: "Intro",
	outro: "Outro",
	custom: "Custom",
};

function getSectionName({
	element,
}: {
	element: TimelineTrack["elements"][number];
}): string {
	const savedName = element.lyricslop?.sectionName?.trim();
	if (savedName) return savedName;
	return element.name.split(":")[0]?.trim() || "Section";
}

function getSectionKind({ name }: { name: string }): LyricSectionKind | null {
	const normalized = name
		.trim()
		.toLowerCase()
		.replace(/\s+\d+$/, "");
	switch (normalized) {
		case "hook":
		case "verse":
		case "bridge":
		case "intro":
		case "outro":
		case "custom":
			return normalized;
		default:
			return null;
	}
}

/**
 * Derives the structure rail from native cue clips, so an existing project is
 * upgraded without needing to re-insert its Lyric Song asset.
 */
export function getLyricslopSectionRanges({
	tracks,
}: {
	tracks: TimelineTrack[];
}): LyricslopSectionRange[] {
	const sections = new Map<
		string,
		{
			id: string;
			sectionId: string;
			instanceId: string;
			name: string;
			fallbackColor?: string;
			isDetached: boolean;
			startTime: MediaTime;
			endTime: MediaTime;
		}
	>();

	for (const track of tracks) {
		if (!isLyricslopCueTrack({ track })) continue;
		for (const element of track.elements) {
			const sectionId = element.lyricslop?.sectionId;
			const instanceId = element.lyricslop?.instanceId;
			if (!sectionId || !instanceId) continue;
			const rangeId = `${instanceId}:${sectionId}`;
			const endTime = addMediaTime({
				a: element.startTime,
				b: element.duration,
			});
			const current = sections.get(rangeId);
			if (current) {
				current.startTime = minMediaTime({
					a: current.startTime,
					b: element.startTime,
				});
				current.endTime = maxMediaTime({ a: current.endTime, b: endTime });
				continue;
			}
			sections.set(rangeId, {
				id: rangeId,
				sectionId,
				instanceId,
				name: getSectionName({ element }),
				fallbackColor: element.lyricslop?.sectionColor,
				isDetached: element.lyricslop?.bundleId === sectionId,
				startTime: element.startTime,
				endTime,
			});
		}
	}

	const occurrences = new Map<LyricSectionKind, number>();
	return [...sections.values()]
		.sort((a, b) => a.startTime - b.startTime)
		.map((section) => {
			const kind = getSectionKind({ name: section.name });
			if (!kind) {
				return {
					...section,
					color: section.fallbackColor ?? "hsl(187 76% 48%)",
				};
			}

			const occurrence = (occurrences.get(kind) ?? 0) + 1;
			occurrences.set(kind, occurrence);
			return {
				...section,
				name: `${SECTION_LABELS[kind]} ${occurrence}`,
				color: sectionColor({ kind, occurrence }),
			};
		});
}

export function getLyricslopSectionColor({
	track,
	sectionId,
	instanceId,
	fallbackColor,
}: {
	track: TimelineTrack;
	sectionId?: string;
	instanceId?: string;
	fallbackColor?: string;
}): string | undefined {
	if (!sectionId || !instanceId) return fallbackColor;
	return (
		getLyricslopSectionRanges({ tracks: [track] }).find(
			(section) =>
				section.sectionId === sectionId && section.instanceId === instanceId,
		)?.color ?? fallbackColor
	);
}

/** A Lyric Song exposes a native text track so every timed word stays editable. */
export function isLyricslopCueTrack({
	track,
}: {
	track: TimelineTrack;
}): boolean {
	return (
		track.type === "text" &&
		track.elements.length > 0 &&
		track.elements.every((element) => element.lyricslop?.role === "cue")
	);
}

export function isLyricslopAudioTrack({
	track,
}: {
	track: TimelineTrack;
}): boolean {
	return (
		track.type === "audio" &&
		track.elements.some((element) => element.lyricslop?.role === "audio")
	);
}

export function getLyricslopTrackLabel({
	track,
}: {
	track: TimelineTrack;
}): string | null {
	if (isLyricslopCueTrack({ track })) return "Lyrics";
	if (isLyricslopAudioTrack({ track })) return "Song audio";
	return null;
}

export function getVisibleTimelineTracks({
	scene,
}: {
	scene: TScene | null;
}): TimelineTrack[] {
	if (!scene) return [];

	const lyricCueTracks = scene.tracks.overlay.filter((track) =>
		isLyricslopCueTrack({ track }),
	);
	const lyricAudioTracks = scene.tracks.audio.filter((track) =>
		isLyricslopAudioTrack({ track }),
	);

	if (lyricCueTracks.length === 0 && lyricAudioTracks.length === 0) {
		return [...scene.tracks.overlay, scene.tracks.main, ...scene.tracks.audio];
	}

	// A Lyric Song is one asset composed of two independently editable lanes:
	// captions first, its synced audio second. Keep that block together and
	// place the video/main lane below it so footage never splits the song apart.
	return [
		...lyricCueTracks,
		...lyricAudioTracks,
		...scene.tracks.overlay.filter((track) => !isLyricslopCueTrack({ track })),
		scene.tracks.main,
		...scene.tracks.audio.filter((track) => !isLyricslopAudioTrack({ track })),
	];
}
