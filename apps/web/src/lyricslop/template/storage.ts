import type { FootageSlot, LyricslopTemplateState } from "./contracts";

const STORAGE_PREFIX = "lyricslop:template:";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseFootageSlot(value: unknown): FootageSlot | null {
	if (!isRecord(value)) return null;
	const candidate = value;
	if (candidate.kind === "virtual" && typeof candidate.label === "string") {
		return { kind: "virtual", label: candidate.label };
	}
	if (
		(candidate.kind === "timeline-video" || candidate.kind === undefined) &&
		typeof candidate.trackId === "string" &&
		typeof candidate.elementId === "string" &&
		typeof candidate.label === "string"
	) {
		return {
			kind: "timeline-video",
			trackId: candidate.trackId,
			elementId: candidate.elementId,
			label: candidate.label,
		};
	}
	return null;
}

function parseTemplateState(value: unknown): LyricslopTemplateState | null {
	if (!isRecord(value)) return null;
	const candidate = value;
	const footageSlot =
		candidate.footageSlot === null
			? null
			: parseFootageSlot(candidate.footageSlot);
	if (
		typeof candidate.name !== "string" ||
		(candidate.status !== "draft" && candidate.status !== "locked") ||
		typeof candidate.version !== "number" ||
		(footageSlot === null && candidate.footageSlot !== null)
	) {
		return null;
	}
	return {
		name: candidate.name,
		status: candidate.status,
		version: candidate.version,
		footageSlot,
		...(typeof candidate.lyricsTrackId === "string"
			? { lyricsTrackId: candidate.lyricsTrackId }
			: {}),
	};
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
		return parseTemplateState(parsed);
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
	window.localStorage.setItem(
		`${STORAGE_PREFIX}${projectId}`,
		JSON.stringify(state),
	);
}
