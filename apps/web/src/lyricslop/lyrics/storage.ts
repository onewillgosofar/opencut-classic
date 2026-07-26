import type { LyricslopTemplateDraft, LyricReviewState } from "./contracts";

const REVIEW_STORAGE_KEY = "lyricslop:lyric-review:v2";
const TEMPLATE_DRAFT_PREFIX = "lyricslop:template-draft:";

export function loadLyricReview(): LyricReviewState | null {
	try {
		const value: unknown = JSON.parse(window.localStorage.getItem(REVIEW_STORAGE_KEY) ?? "null");
		return isLyricReviewState(value) ? value : null;
	} catch {
		return null;
	}
}

export function saveLyricReview(state: LyricReviewState): void {
	window.localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(state));
}

export function saveTemplateDraft(draft: LyricslopTemplateDraft): void {
	window.localStorage.setItem(`${TEMPLATE_DRAFT_PREFIX}${draft.projectId}`, JSON.stringify(draft));
}

export function loadTemplateDraft({ projectId }: { projectId: string }): LyricslopTemplateDraft | null {
	try {
		const value: unknown = JSON.parse(window.localStorage.getItem(`${TEMPLATE_DRAFT_PREFIX}${projectId}`) ?? "null");
		return isTemplateDraft(value) ? value : null;
	} catch {
		return null;
	}
}

function isLyricReviewState(value: unknown): value is LyricReviewState {
	if (!isRecord(value)) return false;
	return value.version === 2 && typeof value.songName === "string" && Array.isArray(value.lines) && Array.isArray(value.sections) && isRecord(value.timings);
}

function isTemplateDraft(value: unknown): value is LyricslopTemplateDraft {
	return isRecord(value) && typeof value.projectId === "string" && typeof value.songName === "string" && Array.isArray(value.lines) && Array.isArray(value.cues) && isRecord(value.section);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
