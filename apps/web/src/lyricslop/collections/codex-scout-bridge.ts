import "server-only";

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type {
	CandidateEvidence,
	CodexScoutRequest,
	CollectionBrief,
	ScoutCandidate,
	ScoutPlatform,
} from "./contracts";

const ROOT = path.join(homedir(), "Library", "Application Support", "Lyricslop", "scout-bridge");

function safeId(value: string) {
	return value.replaceAll(/[^a-z0-9_-]/gi, "-");
}

function requestFile(id: string) {
	return path.join(ROOT, `${safeId(id)}.json`);
}

function publicUrl(value: unknown) {
	if (typeof value !== "string") return undefined;
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
	} catch {
		return undefined;
	}
}

function platform(value: unknown, fallback: ScoutPlatform): ScoutPlatform {
	if (value === "instagram" || value === "youtube" || value === "tiktok") return value;
	return fallback;
}

function finiteNumber(value: unknown) {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function candidateEvidence(value: unknown): CandidateEvidence[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item) => {
		if (!item || typeof item !== "object") return [];
		const candidate = item as Partial<CandidateEvidence>;
		if (!candidate.kind || !candidate.result || typeof candidate.summary !== "string") return [];
		return [{
			kind: candidate.kind,
			result: candidate.result,
			summary: candidate.summary.slice(0, 400),
			...(typeof candidate.confidence === "number" ? { confidence: candidate.confidence } : {}),
		}];
	});
}

/** Validate untrusted Codex/Monid output before it becomes browser-visible data. */
export function normalizeCodexCandidates({
	collectionId,
	brief,
	requestId,
	value,
}: {
	collectionId: string;
	brief: CollectionBrief;
	requestId: string;
	value: unknown;
}): ScoutCandidate[] {
	if (!Array.isArray(value)) throw new Error("Codex must return a candidates array.");
	const fallback = brief.platforms[0] ?? "tiktok";
	return value.flatMap((item): ScoutCandidate[] => {
		if (!item || typeof item !== "object") return [];
		const candidate = item as Record<string, unknown>;
		const sourceUrl = publicUrl(candidate.sourceUrl);
		if (!sourceUrl) return [];
		const width = finiteNumber(candidate.width);
		const height = finiteNumber(candidate.height);
		const durationMs = finiteNumber(candidate.durationMs);
		const vertical = !width || !height || height >= width;
		const scores = candidate.scores && typeof candidate.scores === "object"
			? candidate.scores as Record<string, unknown>
			: {};
		const previewUrl = publicUrl(candidate.previewUrl);
		const posterUrl = publicUrl(candidate.posterUrl);
		return [{
			id: crypto.randomUUID(),
			collectionId,
			platform: platform(candidate.platform, fallback),
			sourceUrl,
			...(typeof candidate.creatorHandle === "string" ? { creatorHandle: candidate.creatorHandle.slice(0, 120) } : {}),
			...(typeof candidate.sourcePublishedAt === "string" ? { sourcePublishedAt: candidate.sourcePublishedAt } : {}),
			...(durationMs !== undefined ? { durationMs } : {}),
			...(width !== undefined ? { width } : {}),
			...(height !== undefined ? { height } : {}),
			...(previewUrl ? { previewUrl } : {}),
			...(posterUrl ? { posterUrl } : {}),
			scoutRunId: typeof candidate.scoutRunId === "string" && candidate.scoutRunId.length <= 160 ? candidate.scoutRunId : requestId,
			status: vertical ? "candidate" : "unavailable",
			scores: {
				...(finiteNumber(scores.visualFit) !== undefined ? { visualFit: finiteNumber(scores.visualFit) } : {}),
				...(finiteNumber(scores.trendContext) !== undefined ? { trendContext: finiteNumber(scores.trendContext) } : {}),
				technicalQuality: finiteNumber(scores.technicalQuality) ?? (vertical ? 70 : 0),
			},
			evidence: [
				{ kind: "availability", result: "informational", summary: "Public candidate returned by the local Codex + Monid scout." },
				{ kind: "format", result: vertical ? "pass" : "fail", summary: vertical ? "Vertical format passed the initial metadata check." : "Source metadata is not vertical." },
				...candidateEvidence(candidate.evidence),
			],
			...(typeof candidate.why === "string" ? { why: candidate.why.slice(0, 600) } : {}),
		}];
	});
}

async function persist(request: CodexScoutRequest) {
	request.updatedAt = new Date().toISOString();
	await mkdir(ROOT, { recursive: true });
	await writeFile(requestFile(request.id), JSON.stringify(request, null, 2));
	return request;
}

export async function createCodexScoutRequest({ collectionId, brief }: { collectionId: string; brief: CollectionBrief }) {
	const now = new Date().toISOString();
	return persist({
		id: crypto.randomUUID(),
		collectionId,
		brief,
		status: "awaiting_codex",
		createdAt: now,
		updatedAt: now,
		candidates: [],
		activity: [{
			id: crypto.randomUUID(),
			stage: "queued",
			status: "pending",
			label: "Brief saved locally",
			detail: "Waiting for Codex to begin public-source discovery through Monid. No external call has run yet.",
			createdAt: now,
		}],
	});
}

export async function getCodexScoutRequest(id: string) {
	try {
		return JSON.parse(await readFile(requestFile(id), "utf8")) as CodexScoutRequest;
	} catch {
		return null;
	}
}

export async function startCodexScoutRequest(id: string) {
	const request = await getCodexScoutRequest(id);
	if (!request) return null;
	if (request.status === "running") return request;
	request.status = "running";
	request.activity = (request.activity ?? []).map((item) => item.stage === "queued" && item.status === "pending" ? { ...item, status: "completed" as const } : item);
	request.activity = [...(request.activity ?? []), {
		id: crypto.randomUUID(),
		stage: "discovery",
		status: "running",
		label: "Monid discovery started",
		detail: `Calls: TikTok Search V3, Instagram Reels Search and YouTube Shorts V2 for the selected platforms.`,
		createdAt: new Date().toISOString(),
	}];
	return persist(request);
}

export async function listCodexScoutRequests() {
	await mkdir(ROOT, { recursive: true });
	const entries = await readdir(ROOT, { withFileTypes: true });
	const requests = await Promise.all(
		entries
			.filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
			.map((entry) => getCodexScoutRequest(entry.name.slice(0, -".json".length))),
	);
	return requests
		.filter((request): request is CodexScoutRequest => request !== null)
		.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export async function completeCodexScoutRequest({ id, candidates, note }: { id: string; candidates: unknown; note?: string }) {
	const request = await getCodexScoutRequest(id);
	if (!request) return null;
	const normalized = normalizeCodexCandidates({ collectionId: request.collectionId, brief: request.brief, requestId: request.id, value: candidates });
	if (normalized.length === 0) throw new Error("No valid public candidate URLs were supplied.");
	request.status = "ready";
	request.candidates = normalized;
	request.note = typeof note === "string" ? note.slice(0, 1_200) : undefined;
	request.activity = [
		...(request.activity ?? []).map((item) => item.status === "running" ? { ...item, status: "completed" as const } : item),
		{
			id: crypto.randomUUID(),
			stage: "ready",
			status: "completed",
			label: `${normalized.length} recommendations returned`,
			detail: "Public source URLs were normalized before they became available for artist review.",
			createdAt: new Date().toISOString(),
		},
	];
	return persist(request);
}

export async function failCodexScoutRequest({ id, note }: { id: string; note: string }) {
	const request = await getCodexScoutRequest(id);
	if (!request) return null;
	request.status = "failed";
	request.note = note.slice(0, 1_200);
	request.activity = [
		...(request.activity ?? []).map((item) => item.status === "running" ? { ...item, status: "failed" as const } : item),
		{
			id: crypto.randomUUID(),
			stage: "failed",
			status: "failed",
			label: "Scout stopped",
			detail: request.note,
			createdAt: new Date().toISOString(),
		},
	];
	return persist(request);
}
