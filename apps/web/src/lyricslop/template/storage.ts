import type { LyricslopTemplateState } from "./contracts";

const STORAGE_PREFIX = "lyricslop:template:";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFootageSlot(value: unknown): boolean {
	if (!isRecord(value)) return false;
	const candidate = value;
	return (
		typeof candidate.trackId === "string" &&
		typeof candidate.elementId === "string" &&
		typeof candidate.label === "string"
	);
}

function isTemplateState(value: unknown): value is LyricslopTemplateState {
	if (!isRecord(value)) return false;
	const candidate = value;
	return (
		typeof candidate.name === "string" &&
		(candidate.status === "draft" || candidate.status === "locked") &&
		typeof candidate.version === "number" &&
		(candidate.footageSlot === null || isFootageSlot(candidate.footageSlot))
	);
}

export function loadTemplateState({
	projectId,
}: {
	projectId: string;
}): LyricslopTemplateState | null {
	try {
		const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${projectId}`);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		return isTemplateState(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

export function saveTemplateState({
	projectId,
	state,
}: {
	projectId: string;
	state: LyricslopTemplateState;
}): void {
	window.localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, JSON.stringify(state));
}
