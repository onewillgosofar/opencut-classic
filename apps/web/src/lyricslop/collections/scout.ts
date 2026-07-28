import "server-only";

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { CollectionBrief, ScoutCandidate, ScoutPlatform, ScoutSetup } from "./contracts";

const execFileAsync = promisify(execFile);

export interface ScoutProvider {
	getSetup(): ScoutSetup;
	scout(input: { collectionId: string; brief: CollectionBrief }): Promise<ScoutCandidate[]>;
}

const endpoints: Record<ScoutPlatform, { endpoint: string; params: (keyword: string) => Record<string, unknown> }> = {
	tiktok: {
		endpoint: "/api/v1/tiktok/app/v3/fetch_video_search_result",
		params: (keyword) => ({ keyword, offset: 0, count: 10, sort_type: 0, publish_time: 0, region: "US" }),
	},
	instagram: {
		endpoint: "/api/v1/instagram/v2/search_reels",
		params: (keyword) => ({ keyword }),
	},
	youtube: {
		endpoint: "/api/v1/youtube/web_v2/get_shorts_search_v2",
		params: (keyword) => ({ keyword, sort_by: "relevance" }),
	},
};

function setup(): ScoutSetup {
	return {
		monidConfigured: true,
		ready: true,
		message: "Monid CLI is used locally. Its active key stays in the local Monid keychain and is checked when a scout starts.",
	};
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

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
	return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function array(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function firstUrl(value: unknown) {
	for (const candidate of array(value)) {
		const url = publicUrl(candidate);
		if (url) return url;
	}
	return undefined;
}

function mappedRecords(platform: ScoutPlatform, output: unknown): Array<{ sourceUrl: string; previewUrl?: string; posterUrl?: string; creatorHandle?: string; durationMs?: number; width?: number; height?: number }> {
	const root = record(output);
	if (platform === "tiktok") {
		return array(root.search_item_list).flatMap((item) => {
			const info = record(record(item).aweme_info);
			const video = record(info.video);
			const sourceUrl = publicUrl(info.share_url) ?? publicUrl(record(info.share_info).share_url);
			const previewUrl = firstUrl(record(video.play_addr).url_list) ?? firstUrl(record(video.download_no_watermark_addr).url_list);
			if (!sourceUrl || !previewUrl || !new URL(sourceUrl).pathname.includes("/video/")) return [];
			return [{
				sourceUrl, previewUrl, posterUrl: firstUrl(record(video.cover).url_list) ?? firstUrl(record(video.origin_cover).url_list),
				creatorHandle: typeof record(info.author).unique_id === "string" ? record(info.author).unique_id as string : undefined,
				durationMs: typeof video.duration === "number" ? video.duration : undefined,
				width: typeof video.width === "number" ? video.width : undefined,
				height: typeof video.height === "number" ? video.height : undefined,
			}];
		});
	}
	if (platform === "instagram") {
		return array(record(root.data).items).flatMap((item) => {
			const reel = record(item);
			const code = typeof reel.code === "string" ? reel.code : undefined;
			const previewUrl = publicUrl(record(array(reel.video_versions)[0]).url);
			if (!code || !previewUrl) return [];
			return [{
				sourceUrl: `https://www.instagram.com/reel/${code}/`, previewUrl,
				posterUrl: publicUrl(record(array(record(reel.image_versions).items)[0]).url),
				creatorHandle: typeof record(reel.user).username === "string" ? record(reel.user).username as string : undefined,
				durationMs: typeof reel.video_duration === "number" ? Math.round(reel.video_duration * 1_000) : undefined,
				width: typeof reel.original_width === "number" ? reel.original_width : undefined,
				height: typeof reel.original_height === "number" ? reel.original_height : undefined,
			}];
		});
	}
	return array(root.shorts).flatMap((item) => {
		const short = record(item);
		const sourceUrl = publicUrl(short.url);
		if (!sourceUrl || !new URL(sourceUrl).pathname.includes("/shorts/")) return [];
		return [{
			sourceUrl, posterUrl: publicUrl(record(array(short.thumbnails)[0]).url),
			creatorHandle: typeof short.author === "string" && short.author ? short.author : undefined,
		}];
	});
}

async function monidRun({ platform, keyword }: { platform: ScoutPlatform; keyword: string }) {
	const config = endpoints[platform];
	try {
		const { stdout } = await execFileAsync("monid", ["run", "-p", "tikhub", "-e", config.endpoint, "--query", JSON.stringify(config.params(keyword)), "-j", "-w", "30"], {
			env: { ...process.env, NO_COLOR: "1" },
			maxBuffer: 12 * 1024 * 1024,
		});
		const result = JSON.parse(stdout) as { status?: string; output?: unknown; providerResponse?: { httpStatus?: number; error?: unknown }; runId?: string; cost?: { value?: number; currency?: string } };
		if (result.status !== "COMPLETED" || (result.providerResponse?.httpStatus ?? 200) >= 400) {
			throw new Error(`${platformLabel(platform)} search failed: ${JSON.stringify(result.providerResponse?.error ?? result.status ?? "unknown provider error")}`);
		}
		return { platform, endpoint: config.endpoint, runId: result.runId ?? crypto.randomUUID(), output: result.output, cost: result.cost };
	} catch (error) {
		throw new Error(error instanceof Error ? error.message : `${platformLabel(platform)} search could not run.`);
	}
}

function platformLabel(platform: ScoutPlatform) {
	return platform === "instagram" ? "Instagram Reels" : platform === "youtube" ? "YouTube Shorts" : "TikTok";
}

/** Uses inspected, fixed public-search endpoints; browser input never supplies a provider or command. */
export const monidScoutProvider: ScoutProvider = {
	getSetup: setup,
	async scout({ collectionId, brief }) {
		const keyword = brief.prompt.trim().slice(0, 200);
		if (!keyword) throw new Error("Add a creative direction before starting the scout.");
		const results = await Promise.allSettled(brief.platforms.map((platform) => monidRun({ platform, keyword })));
		const successful = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
		if (successful.length === 0) {
			const errors = results.flatMap((result) => result.status === "rejected" ? [result.reason instanceof Error ? result.reason.message : "Unknown Monid error"] : []);
			throw new Error(errors.join(" · "));
		}
		const candidates: ScoutCandidate[] = [];
		for (const { platform, endpoint, runId, output } of successful) {
			for (const mapped of mappedRecords(platform, output)) {
				const { sourceUrl, previewUrl, posterUrl, creatorHandle, durationMs, width, height } = mapped;
				candidates.push({
					id: crypto.randomUUID(), collectionId, platform, sourceUrl,
					creatorHandle, durationMs, width, height, previewUrl, posterUrl, scoutRunId: runId,
					status: !width || !height || height >= width ? "candidate" : "unavailable",
					scores: { technicalQuality: !width || !height || height >= width ? 70 : 0 },
					evidence: [{ kind: "availability", result: "informational", summary: `${platformLabel(platform)} via ${endpoint} · Monid run ${runId}.` }],
				});
			}
		}
		const unique = Array.from(new Map(candidates.map((candidate) => [candidate.sourceUrl, candidate])).values()).slice(0, 30);
		if (unique.length === 0) throw new Error("Monid completed but returned no public video URLs that Lyricslop can review.");
		return unique;
	},
};
