import { processMediaAssets } from "@/media/processing";
import type { LyricSong } from "./contracts";
import type { LyricPreset } from "./presets";
import type { LyricSongRange } from "./structure";
import { insertLyricSongRangeIntoTimeline } from "./insert";
import {
	createVirtualFootageSlot,
	type LyricslopTemplateState,
} from "@/lyricslop/template/contracts";
import { saveTemplateState } from "@/lyricslop/template/storage";

export interface QuickCreateProjectResult {
	projectId: string;
	template: LyricslopTemplateState;
}

export async function buildQuickCreateProject({
	song,
	range,
	preset,
	name,
}: {
	song: LyricSong;
	range: LyricSongRange;
	preset: LyricPreset;
	name: string;
}): Promise<QuickCreateProjectResult> {
	if (song.status !== "ready") {
		throw new Error("Re-align this song before creating a template.");
	}
	if (range.endMs <= range.startMs) {
		throw new Error("Choose a valid song range.");
	}

	const { EditorCore } = await import("@/core");
	const editor = EditorCore.getInstance();
	const projectId = await editor.project.createNewProject({ name });
	const [processed] = await processMediaAssets({ files: [song.file] });
	if (!processed || processed.type !== "audio") {
		throw new Error("Could not prepare the song audio.");
	}
	const mediaAsset = await editor.media.addMediaAsset({
		projectId,
		asset: processed,
	});
	if (!mediaAsset) {
		throw new Error("Could not save the song audio to this project.");
	}

	const inserted = insertLyricSongRangeIntoTimeline({
		editor,
		song,
		mediaAsset,
		range,
		preset,
	});
	const template: LyricslopTemplateState = {
		name,
		status: "draft",
		version: 1,
		footageSlot: createVirtualFootageSlot(),
		lyricsTrackId: inserted.textTrackId,
		source: {
			songId: song.id,
			songVersion: song.masterVersion,
			startMs: range.startMs,
			endMs: range.endMs,
			...(range.sectionId ? { sectionId: range.sectionId } : {}),
			presetId: preset.id,
		},
	};
	saveTemplateState({ projectId, state: template });
	await editor.save.flush();
	return { projectId, template };
}
