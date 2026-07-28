import type { LockedTemplateRecord } from "@/lyricslop/render/contracts";

export const SCOUT_PLATFORMS = ["tiktok", "instagram", "youtube"] as const;
export type ScoutPlatform = (typeof SCOUT_PLATFORMS)[number];
export type ScoutPriority = "visual" | "balanced" | "trend";
export type CandidateStatus = "candidate" | "approved" | "rejected" | "unavailable";
export type BatchStatus = "queued" | "running" | "completed" | "completed_with_errors";
export type BatchJobStatus =
	| "queued"
	| "downloading"
	| "preparing"
	| "rendering"
	| "completed"
	| "failed";

export type CandidateEvidence = {
	kind:
		| "format"
		| "overlay"
		| "watermark"
		| "visual_match"
		| "trend"
		| "duplicate"
		| "availability";
	result: "pass" | "warning" | "fail" | "informational";
	summary: string;
	confidence?: number;
};

export type ScoutCandidate = {
	id: string;
	collectionId: string;
	platform: ScoutPlatform;
	sourceUrl: string;
	creatorHandle?: string;
	sourcePublishedAt?: string;
	durationMs?: number;
	width?: number;
	height?: number;
	previewUrl?: string;
	posterUrl?: string;
	scoutRunId: string;
	status: CandidateStatus;
	scores: { visualFit?: number; trendContext?: number; technicalQuality?: number };
	evidence: CandidateEvidence[];
	why?: string;
};

export type CollectionBrief = {
	prompt: string;
	referenceUrls: string[];
	platforms: ScoutPlatform[];
	priority: ScoutPriority;
	hardFilters: {
		vertical: boolean;
		noText: boolean;
		noWatermark: boolean;
		minimumHeight: number;
		publicSource: boolean;
	};
};

export type CollectionBatchJob = {
	id: string;
	batchId: string;
	candidateId: string;
	status: BatchJobStatus;
	progress: number;
	message: string;
	sourceError?: string;
	outputUrl?: string;
	attempts: number;
};

export type CollectionBatch = {
	id: string;
	collectionId: string;
	templateId: string;
	candidateIds: string[];
	rightsConfirmedAt: string;
	status: BatchStatus;
	jobs: CollectionBatchJob[];
	createdAt: string;
	updatedAt: string;
};

export type LyricCollection = {
	id: string;
	name: string;
	template: LockedTemplateRecord;
	brief: CollectionBrief;
	candidates: ScoutCandidate[];
	batches: CollectionBatch[];
	codexScoutRequestId?: string;
	createdAt: string;
	updatedAt: string;
};

export type ScoutSetup = {
	monidConfigured: boolean;
	ready: boolean;
	message: string;
};

/**
 * A local handoff from the browser workspace to the Codex scout. Only the
 * collection brief crosses this boundary; artist media never does.
 */
export type CodexScoutRequest = {
	id: string;
	collectionId: string;
	brief: CollectionBrief;
	status: "awaiting_codex" | "running" | "ready" | "failed";
	createdAt: string;
	updatedAt: string;
	candidates: ScoutCandidate[];
	note?: string;
	activity: CodexScoutActivity[];
};

/** A human-readable, credential-free audit trail for a local Codex scout. */
export type CodexScoutActivity = {
	id: string;
	stage: "queued" | "discovery" | "evaluation" | "ready" | "failed";
	status: "pending" | "running" | "completed" | "failed";
	label: string;
	detail?: string;
	createdAt: string;
};

export const RIGHTS_CONFIRMATION =
	"Ich bestätige, dass ich für alle ausgewählten Clips die erforderlichen Rechte, Einwilligungen oder sonstigen Berechtigungen habe, sie herunterzuladen, zu bearbeiten, mit Musik zu kombinieren und zu veröffentlichen. Ich nutze Lyricslop im Einklang mit geltendem Recht und den Regeln der jeweiligen Plattform.";

export const RIGHTS_SUPPORTING_TEXT =
	"Lyricslop prüft keine Nutzungsrechte und erteilt keine Lizenz. Für Inhalte Dritter übernimmst du die Verantwortung; Lyricslop haftet hierfür nur im gesetzlich zulässigen Umfang.";

export function createCollection({
	name,
	template,
}: {
	name: string;
	template: LockedTemplateRecord;
}): LyricCollection {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		name: name.trim() || `${template.manifest.template.name} collection`,
		template,
		brief: {
			prompt: "",
			referenceUrls: [],
			platforms: [...SCOUT_PLATFORMS],
			priority: "visual",
			hardFilters: {
				vertical: true,
				noText: true,
				noWatermark: true,
				minimumHeight: 1080,
				publicSource: true,
			},
		},
		candidates: [],
		batches: [],
		createdAt: now,
		updatedAt: now,
	};
}

export function isLyricCollection(value: unknown): value is LyricCollection {
	if (!value || typeof value !== "object") return false;
	const candidate = value as Partial<LyricCollection>;
	return (
		typeof candidate.id === "string" &&
		typeof candidate.name === "string" &&
		Boolean(candidate.template) &&
		Boolean(candidate.brief) &&
		Array.isArray(candidate.candidates) &&
		Array.isArray(candidate.batches)
	);
}
