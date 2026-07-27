import { generateUUID } from "@/utils/id";
import type { ElevenLabsTranscriptResponse } from "@/lyricslop/lyrics/contracts";

export const LYRIC_SONG_SCHEMA_VERSION = 1;

export type LyricSectionKind =
	| "hook"
	| "verse"
	| "bridge"
	| "intro"
	| "outro"
	| "custom";

export interface LyricSongWord {
	id: string;
	text: string;
	startMs: number;
	endMs: number;
	confidence?: number;
}

export interface LyricSongLine {
	id: string;
	text: string;
	wordIds: string[];
}

export interface LyricSongSection {
	id: string;
	kind: LyricSectionKind;
	name: string;
	startLineId: string;
	endLineId: string;
	color: string;
	/** Sections created by a split share one logical root such as Verse 1. */
	splitGroupId?: string;
	/** Alphabetic child marker for split sections, e.g. Verse 1a / Verse 1b. */
	variant?: string;
}

export interface LyricSong {
	id: string;
	schemaVersion: typeof LYRIC_SONG_SCHEMA_VERSION;
	name: string;
	file: File;
	durationMs: number;
	provider: "elevenlabs";
	status: "review" | "ready" | "error";
	masterVersion: number;
	words: LyricSongWord[];
	lines: LyricSongLine[];
	sections: LyricSongSection[];
	createdAt: string;
	updatedAt: string;
}

const SECTION_COLOR_HUES: Record<LyricSectionKind, number> = {
	hook: 142,
	verse: 0,
	intro: 262,
	bridge: 38,
	outro: 217,
	custom: 187,
};

// Keep repeated sections recognisable as the same family, while making every
// occurrence obvious at a glance on a dense timeline. Lightness alone made
// Hook 1 and Hook 2 too similar in the Studio's dark UI.
const SECTION_COLOR_VARIANTS = [
	{ hueShift: 0, saturation: 76, lightness: 40 },
	{ hueShift: 18, saturation: 96, lightness: 62 },
	{ hueShift: -20, saturation: 84, lightness: 28 },
	{ hueShift: 34, saturation: 92, lightness: 72 },
] as const;

export function sectionColor({
	kind,
	occurrence = 1,
}: {
	kind: LyricSectionKind;
	occurrence?: number;
}): string {
	const variant =
		SECTION_COLOR_VARIANTS[
			(Math.max(1, occurrence) - 1) % SECTION_COLOR_VARIANTS.length
		];
	const hue = (SECTION_COLOR_HUES[kind] + variant.hueShift + 360) % 360;
	return `hsl(${hue} ${variant.saturation}% ${variant.lightness}%)`;
}

function isSentenceEnd(text: string): boolean {
	return /[.!?…]$/.test(text.trim());
}

function visibleWords(
	transcript: ElevenLabsTranscriptResponse,
): LyricSongWord[] {
	return transcript.words
		.filter((word) => word.type !== "spacing" && word.type !== "punctuation")
		.map((word) => ({
			id: generateUUID(),
			text: word.text.trim(),
			startMs: Math.round(word.start * 1000),
			endMs: Math.round(word.end * 1000),
			...(typeof word.logprob === "number" ? { confidence: word.logprob } : {}),
		}))
		.filter((word) => word.text.length > 0);
}

export function createLyricSongFromTranscript({
	file,
	durationMs,
	transcript,
}: {
	file: File;
	durationMs: number;
	transcript: ElevenLabsTranscriptResponse;
}): LyricSong {
	const words = visibleWords(transcript);
	const lines: LyricSongLine[] = [];
	let current: LyricSongWord[] = [];
	for (const word of words) {
		current.push(word);
		if (isSentenceEnd(word.text)) {
			lines.push({
				id: generateUUID(),
				text: current.map((item) => item.text).join(" "),
				wordIds: current.map((item) => item.id),
			});
			current = [];
		}
	}
	if (current.length > 0) {
		lines.push({
			id: generateUUID(),
			text: current.map((item) => item.text).join(" "),
			wordIds: current.map((item) => item.id),
		});
	}
	const now = new Date().toISOString();
	return {
		id: generateUUID(),
		schemaVersion: LYRIC_SONG_SCHEMA_VERSION,
		name: file.name.replace(/\.[^.]+$/, ""),
		file,
		durationMs,
		provider: "elevenlabs",
		status: "review",
		masterVersion: 1,
		words,
		lines:
			lines.length > 0
				? lines
				: [{ id: generateUUID(), text: transcript.text, wordIds: [] }],
		sections: [],
		createdAt: now,
		updatedAt: now,
	};
}

export function createLyricSongDraft({
	file,
	durationMs,
}: {
	file: File;
	durationMs: number;
}): LyricSong {
	const now = new Date().toISOString();
	return {
		id: generateUUID(),
		schemaVersion: LYRIC_SONG_SCHEMA_VERSION,
		name: file.name.replace(/\.[^.]+$/, ""),
		file,
		durationMs,
		provider: "elevenlabs",
		status: "review",
		masterVersion: 1,
		words: [],
		lines: [{ id: generateUUID(), text: "", wordIds: [] }],
		sections: [],
		createdAt: now,
		updatedAt: now,
	};
}

export function makeSectionName({
	kind,
	sections,
	customName,
}: {
	kind: LyricSectionKind;
	sections: LyricSongSection[];
	customName?: string;
}): string {
	if (kind === "custom") return customName?.trim() || "Custom";
	const label = `${kind.slice(0, 1).toUpperCase()}${kind.slice(1)}`;
	const count = sections.filter((section) => section.kind === kind).length + 1;
	return `${label} ${count}`;
}
