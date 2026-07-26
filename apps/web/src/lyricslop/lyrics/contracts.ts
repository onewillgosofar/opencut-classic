export const MIN_CUE_DURATION_MS = 40;

export const SECTION_LABELS = ["Hook", "Verse", "Bridge", "Intro", "Outro"] as const;
export type SectionLabel = (typeof SECTION_LABELS)[number] | string;

export interface LyricLine {
	id: string;
	text: string;
}

export interface LyricSection {
	id: string;
	label: SectionLabel;
	startLineId: string;
	endLineId: string;
	audioStartMs?: number;
	audioEndMs?: number;
}

export interface LyricCue {
	id: string;
	lineId: string;
	text: string;
	startMs: number;
	endMs: number;
	confidence?: number;
}

export interface SectionTiming {
	sectionId: string;
	cues: LyricCue[];
	status: "ready" | "needs-alignment";
	updatedAt: string;
}

export interface LyricReviewState {
	version: 2;
	songName: string;
	lines: LyricLine[];
	sections: LyricSection[];
	timings: Record<string, SectionTiming>;
	updatedAt: string;
}

export interface LyricslopTemplateDraft {
	projectId: string;
	songName: string;
	section: LyricSection;
	lines: LyricLine[];
	cues: LyricCue[];
	audioStartMs: number;
	audioEndMs: number;
	createdAt: string;
}

export interface ElevenLabsWord {
	text: string;
	start: number;
	end: number;
	logprob?: number;
	loss?: number;
	type?: "word" | "spacing" | "punctuation" | string;
}

export interface ElevenLabsTranscriptResponse {
	text: string;
	words: ElevenLabsWord[];
	languageCode?: string;
}

export function parseElevenLabsTranscriptResponse(value: unknown): ElevenLabsTranscriptResponse | null {
	if (!isRecord(value)) return null;
	if (!Array.isArray(value.words)) return null;
	const words = value.words.flatMap((word) => {
		if (!isRecord(word) || typeof word.text !== "string" || typeof word.start !== "number" || typeof word.end !== "number") return [];
		return [{
			text: word.text,
			start: word.start,
			end: word.end,
			...(typeof word.logprob === "number" ? { logprob: word.logprob } : {}),
			...(typeof word.loss === "number" ? { loss: word.loss } : {}),
			...(typeof word.type === "string" ? { type: word.type } : {}),
		}];
	});
	return {
		text: typeof value.text === "string" ? value.text : words.map((word) => word.text).join(" "),
		words,
		...(typeof value.language_code === "string" ? { languageCode: value.language_code } : {}),
	};
}

export function getApiError({ value, fallback }: { value: unknown; fallback: string }): string {
	return isRecord(value) && typeof value.error === "string" ? value.error : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
