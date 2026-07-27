import type {
	FootageSlot,
	LyricslopTemplateSource,
	LyricslopTemplateState,
} from "./contracts";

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
	const source = parseTemplateSource(candidate.source);
	return {
		name: candidate.name,
		status: candidate.status,
		version: candidate.version,
		footageSlot,
		...(typeof candidate.lyricsTrackId === "string"
			? { lyricsTrackId: candidate.lyricsTrackId }
			: {}),
		...(source ? { source } : {}),
	};
}

function parseTemplateSource(value: unknown): LyricslopTemplateSource | null {
	if (!isRecord(value)) return null;
	if (
		typeof value.songId !== "string" ||
		typeof value.songVersion !== "number" ||
		typeof value.startMs !== "number" ||
		typeof value.endMs !== "number"
	) {
		return null;
	}
	return {
		songId: value.songId,
		songVersion: value.songVersion,
		startMs: value.startMs,
		endMs: value.endMs,
		...(typeof value.sectionId === "string"
			? { sectionId: value.sectionId }
			: {}),
		...(typeof value.presetId === "string" ? { presetId: value.presetId } : {}),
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
