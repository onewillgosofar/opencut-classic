import type { TProject } from "@/project/types";
import type { ElementRef } from "@/timeline/types";

export const LYRICSLOP_TEMPLATE_SCHEMA_VERSION = 1;

export interface FootageSlot {
	trackId: string;
	elementId: string;
	label: string;
}

export interface LyricslopTemplateState {
	name: string;
	status: "draft" | "locked";
	version: number;
	footageSlot: FootageSlot | null;
	lyricsTrackId?: string;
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
}): FootageSlot {
	return {
		trackId: ref.trackId,
		elementId: ref.elementId,
		label,
	};
}
