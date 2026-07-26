import type { LyricslopTemplateManifest } from "@/lyricslop/template/contracts";

export type RenderJobStatus =
	| "queued"
	| "downloading"
	| "preparing"
	| "rendering"
	| "completed"
	| "failed";

export interface LockedTemplateRecord {
	id: string;
	projectId: string;
	createdAt: string;
	manifest: LyricslopTemplateManifest;
	requiredMediaIds: string[];
}

export interface RenderJobSummary {
	id: string;
	status: RenderJobStatus;
	progress: number;
	message: string;
	footageDurationSeconds?: number;
	loopCount?: number;
	outputUrl?: string;
	error?: string;
}

export interface RenderLyricCue {
	text: string;
	startInSeconds: number;
	endInSeconds: number;
	fontFamily: string;
	fontSize: number;
	fontWeight: string | number;
	color: string;
	outlineColor: string;
	outlineWidth: number;
	positionX: number;
	positionY: number;
	scaleX: number;
	scaleY: number;
	rotate: number;
	opacity: number;
}

export interface RemotionRenderProps {
	[key: string]: unknown;
	width: number;
	height: number;
	fps: number;
	durationInFrames: number;
	videoUrl: string;
	audioUrl: string;
	lyrics: RenderLyricCue[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isLyricslopTemplateManifest(
	value: unknown,
): value is LyricslopTemplateManifest {
	return (
		isRecord(value) &&
		value.kind === "lyricslop-template" &&
		isRecord(value.template) &&
		isRecord(value.project)
	);
}

export function isLockedTemplateRecord(
	value: unknown,
): value is LockedTemplateRecord {
	return (
		isRecord(value) &&
		typeof value.id === "string" &&
		typeof value.projectId === "string" &&
		typeof value.createdAt === "string" &&
		Array.isArray(value.requiredMediaIds) &&
		value.requiredMediaIds.every((id) => typeof id === "string") &&
		isLyricslopTemplateManifest(value.manifest)
	);
}

export function isRenderJobSummary(value: unknown): value is RenderJobSummary {
	return (
		isRecord(value) &&
		typeof value.id === "string" &&
		typeof value.status === "string" &&
		typeof value.progress === "number" &&
		typeof value.message === "string"
	);
}
