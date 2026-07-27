import "server-only";

import type {
	CandidateEvidence,
	CollectionBrief,
	ScoutCandidate,
	ScoutSetup,
} from "./contracts";

export interface ScoutProvider {
	getSetup(): ScoutSetup;
	scout(input: {
		collectionId: string;
		brief: CollectionBrief;
	}): Promise<ScoutCandidate[]>;
}

function setup(): ScoutSetup {
	const monidConfigured = Boolean(process.env.MONID_API_KEY);
	const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);
	const runConfigured = Boolean(
		process.env.MONID_SCOUT_PROVIDER && process.env.MONID_SCOUT_ENDPOINT,
	);
	return {
		monidConfigured,
		geminiConfigured,
		ready: monidConfigured && geminiConfigured && runConfigured,
		message:
			monidConfigured && geminiConfigured && runConfigured
				? "Scout providers are configured locally."
				: "Add MONID_API_KEY, GEMINI_API_KEY, MONID_SCOUT_PROVIDER and MONID_SCOUT_ENDPOINT to the local server environment to run the scout.",
	};
}

function asArray(value: unknown): Record<string, unknown>[] {
	if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
	if (!value || typeof value !== "object") return [];
	for (const nested of Object.values(value as Record<string, unknown>)) {
		const array = asArray(nested);
		if (array.length > 0) return array;
	}
	return [];
}

function sourceUrlFrom(value: Record<string, unknown>) {
	for (const key of ["sourceUrl", "url", "videoUrl", "link", "shareUrl"]) {
		const candidate = value[key];
		if (typeof candidate !== "string") continue;
		try {
			const url = new URL(candidate);
			if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
		} catch {
			// Ignore provider fields that are not public URLs.
		}
	}
	return null;
}

function platformFrom(url: string, fallback: CollectionBrief["platforms"][number]) {
	const host = new URL(url).hostname.toLowerCase();
	if (host.includes("instagram")) return "instagram" as const;
	if (host.includes("youtube") || host.includes("youtu.be")) return "youtube" as const;
	return fallback === "instagram" || fallback === "youtube" ? fallback : "tiktok" as const;
}

function isPublicPreviewUrl(value: string) {
	try {
		const url = new URL(value);
		const host = url.hostname.toLowerCase();
		return (
			url.protocol === "https:" &&
			host !== "localhost" &&
			!host.startsWith("127.") &&
			!host.startsWith("10.") &&
			!host.startsWith("192.168.")
		);
	} catch {
		return false;
	}
}

async function previewPart(url: string) {
	if (!isPublicPreviewUrl(url)) return null;
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		const mimeType = response.headers.get("content-type")?.split(";")[0] ?? "";
		const length = Number(response.headers.get("content-length") ?? "0");
		if (!response.ok || !mimeType.startsWith("image/") || length > 2_000_000) return null;
		const bytes = Buffer.from(await response.arrayBuffer());
		if (bytes.length === 0 || bytes.length > 2_000_000) return null;
		return { inlineData: { mimeType, data: bytes.toString("base64") } };
	} catch {
		return null;
	}
}

async function evaluateVisualFit({ brief, candidates }: { brief: CollectionBrief; candidates: ScoutCandidate[] }) {
	if (!process.env.GEMINI_API_KEY || candidates.length === 0) return candidates;
	// Gemini is deliberately fed public preview imagery only. Source videos are
	// never downloaded during scouting; downloading happens after approval.
	const possibleItems = candidates
		.filter((candidate) => candidate.previewUrl?.startsWith("https://"))
		.slice(0, 12)
		.map((candidate) => ({ id: candidate.id, previewUrl: candidate.previewUrl! }));
	const fetched = await Promise.all(
		possibleItems.map(async (item) => ({ item, part: await previewPart(item.previewUrl) })),
	);
	const items = fetched.filter((sample): sample is { item: (typeof possibleItems)[number]; part: { inlineData: { mimeType: string; data: string } } } => sample.part !== null);
	if (items.length === 0) return candidates;
	const response = await fetch(
		`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				contents: [{
					parts: [{
						text: `You are ranking public short-form video preview images. Return strict JSON only: {"items":[{"id":"...","visualFit":0-100,"why":"short reason","watermark":"pass|warning|fail","overlay":"pass|warning|fail"}]}. Creative brief: ${brief.prompt}. Artist reference links: ${brief.referenceUrls.join(" ")}. The supplied images are candidates in this exact order: ${items.map(({ item }) => item.id).join(", ")}.`,
					}, ...items.map(({ part }) => part)],
				}],
			}),
		},
	);
	if (!response.ok) return candidates;
	const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
	const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
	try {
		const result = JSON.parse(text.replace(/^```json\s*|\s*```$/g, "")) as { items?: Array<{ id?: string; visualFit?: number; why?: string; watermark?: CandidateEvidence["result"]; overlay?: CandidateEvidence["result"] }> };
		const byId = new Map(result.items?.filter((item): item is Required<Pick<typeof item, "id">> & typeof item => typeof item.id === "string").map((item) => [item.id, item]) ?? []);
		return candidates.map((candidate) => {
			const insight = byId.get(candidate.id);
			if (!insight) return candidate;
			const visionEvidence: CandidateEvidence[] = [
				{ kind: "visual_match", result: "informational", summary: insight.why ?? "Gemini evaluated this preview against the collection brief." },
				{ kind: "watermark", result: insight.watermark ?? "warning", summary: "Gemini watermark assessment." },
				{ kind: "overlay", result: insight.overlay ?? "warning", summary: "Gemini on-screen text assessment." },
			];
			return {
				...candidate,
				scores: { ...candidate.scores, visualFit: Math.max(0, Math.min(100, Number(insight.visualFit ?? candidate.scores.visualFit ?? 0))) },
				why: insight.why ?? candidate.why,
				evidence: [...candidate.evidence, ...visionEvidence],
			};
		});
	} catch {
		return candidates;
	}
}

/**
 * Provider boundary intentionally owns no Monid endpoint schema. Monid's
 * catalog is discovered at runtime, then a compatible public-social tool is
 * selected by the local operator rather than hard-coding an unstable tool ID.
 */
export const monidScoutProvider: ScoutProvider = {
	getSetup: setup,
	async scout({ collectionId, brief }) {
		const config = setup();
		if (!config.ready) throw new Error(config.message);
		const response = await fetch("https://api.monid.ai/v1/discover", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${process.env.MONID_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				query: `Find public ${brief.platforms.join(", ")} short-form video research tools for: ${brief.prompt}`,
				limit: 10,
			}),
		});
		if (!response.ok) throw new Error("Monid could not discover a public social scout tool.");
		const run = await fetch("https://api.monid.ai/v1/run", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${process.env.MONID_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				provider: process.env.MONID_SCOUT_PROVIDER,
				endpoint: process.env.MONID_SCOUT_ENDPOINT,
				input: {
					query: brief.prompt,
					platforms: brief.platforms,
					limit: 30,
				},
			}),
		});
		if (run.status === 202) throw new Error("The configured Monid scout is still running. Try again shortly.");
		if (!run.ok) throw new Error("The configured Monid scout could not return public candidates.");
		const output = await run.json() as { runId?: unknown; output?: unknown; providerResponse?: { httpStatus?: number } };
		if ((output.providerResponse?.httpStatus ?? 200) >= 400) throw new Error("The configured Monid provider rejected this scout request.");
		const candidates = asArray(output.output)
			.map((item, index): ScoutCandidate | null => {
				const sourceUrl = sourceUrlFrom(item);
				if (!sourceUrl) return null;
				const width = typeof item.width === "number" ? item.width : undefined;
				const height = typeof item.height === "number" ? item.height : undefined;
				const isVertical = !width || !height || height >= width;
				return {
					id: crypto.randomUUID(), collectionId, platform: platformFrom(sourceUrl, brief.platforms[index % brief.platforms.length] ?? "tiktok"), sourceUrl,
					creatorHandle: typeof item.creatorHandle === "string" ? item.creatorHandle : undefined,
					durationMs: typeof item.durationMs === "number" ? item.durationMs : undefined,
					width, height,
					previewUrl: typeof item.previewUrl === "string" ? item.previewUrl : undefined,
					scoutRunId: typeof output.runId === "string" ? output.runId : crypto.randomUUID(),
					status: isVertical ? "candidate" : "unavailable",
					scores: { technicalQuality: isVertical ? 70 : 0 },
					evidence: [{ kind: "format", result: isVertical ? "pass" : "fail", summary: isVertical ? "Vertical format passed the initial metadata check." : "Source metadata is not vertical." }, { kind: "availability", result: "informational", summary: "Public source returned by the configured Monid provider." }],
				};
			})
			.filter((candidate): candidate is ScoutCandidate => candidate !== null);
		if (candidates.length === 0) throw new Error("The configured Monid provider returned no public video URLs.");
		const evaluated = await evaluateVisualFit({ brief, candidates });
		return evaluated.sort((left, right) => {
			const leftScore = brief.priority === "trend" ? (left.scores.trendContext ?? 0) : brief.priority === "balanced" ? ((left.scores.visualFit ?? 0) + (left.scores.trendContext ?? 0)) / 2 : left.scores.visualFit ?? 0;
			const rightScore = brief.priority === "trend" ? (right.scores.trendContext ?? 0) : brief.priority === "balanced" ? ((right.scores.visualFit ?? 0) + (right.scores.trendContext ?? 0)) / 2 : right.scores.visualFit ?? 0;
			return rightScore - leftScore;
		});
	},
};
