import type { TProject } from "@/project/types";
import type { ElementRef } from "@/timeline/types";

export const LYRICSLOP_TEMPLATE_SCHEMA_VERSION = 1;

export interface TimelineVideoFootageSlot {
	kind: "timeline-video";
	trackId: string;
	elementId: string;
	label: string;
}

export interface VirtualFootageSlot {
	kind: "virtual";
	label: string;
}

/** A template may reserve an empty slot when footage is supplied at render time. */
export type FootageSlot = TimelineVideoFootageSlot | VirtualFootageSlot;

export interface LyricslopTemplateSource {
	songId: string;
	songVersion: number;
	startMs: number;
	endMs: number;
	sectionId?: string;
	presetId?: string;
}

export interface LyricslopTemplateState {
	name: string;
	status: "draft" | "locked";
	version: number;
	footageSlot: FootageSlot | null;
	lyricsTrackId?: string;
	/** Optional V1 provenance. Old templates remain valid without it. */
	source?: LyricslopTemplateSource;
}

export interface LyricslopTemplateManifest {
	schemaVersion: typeof LYRICSLOP_TEMPLATE_SCHEMA_VERSION;
	kind: "lyricslop-template";
	exportedAt: string;
	template: LyricslopTemplateState;
	project: Omit<TProject, "timelineViewState">;
}

export function createDefaultTemplateState({
	projectName,
}: {
	projectName: string;
}): LyricslopTemplateState {
	return {
		name: projectName,
		status: "draft",
		version: 1,
		footageSlot: null,
	};
}

export function toFootageSlot({
	ref,
	label,
}: {
	ref: ElementRef;
	label: string;
}): TimelineVideoFootageSlot {
	return {
		kind: "timeline-video",
		trackId: ref.trackId,
		elementId: ref.elementId,
		label,
	};
}

export function createVirtualFootageSlot(): VirtualFootageSlot {
	return {
		kind: "virtual",
		label: "Footage placeholder",
	};
}
