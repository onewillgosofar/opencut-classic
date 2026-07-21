import type { TProject } from "@/project/types";
import type { AudioElement, AudioTrack } from "@/timeline/types";
import type { LyricslopTemplateManifest, LyricslopTemplateState } from "./contracts";
import { LYRICSLOP_TEMPLATE_SCHEMA_VERSION } from "./contracts";

function serializableAudioElement({
	element,
}: {
	element: AudioElement;
}): AudioElement {
	const { buffer: _buffer, ...serializableElement } = element;
	return serializableElement;
}

function serializableAudioTrack({ track }: { track: AudioTrack }): AudioTrack {
	return {
		...track,
		elements: track.elements.map((element) => serializableAudioElement({ element })),
	};
}

function serializableProject({
	project,
}: {
	project: TProject;
}): Omit<TProject, "timelineViewState"> {
	const { timelineViewState: _timelineViewState, ...projectWithoutView } = project;
	return {
		...projectWithoutView,
		scenes: projectWithoutView.scenes.map((scene) => ({
			...scene,
			tracks: {
				...scene.tracks,
				main: {
					...scene.tracks.main,
					elements: [...scene.tracks.main.elements],
				},
				overlay: scene.tracks.overlay.map((track) => ({
					...track,
					elements: [...track.elements],
				})),
				audio: scene.tracks.audio.map((track) => serializableAudioTrack({ track })),
			},
		})),
	};
}

export function createTemplateManifest({
	project,
	template,
}: {
	project: TProject;
	template: LyricslopTemplateState;
}): LyricslopTemplateManifest {
	return {
		schemaVersion: LYRICSLOP_TEMPLATE_SCHEMA_VERSION,
		kind: "lyricslop-template",
		exportedAt: new Date().toISOString(),
		template,
		project: serializableProject({ project }),
	};
}

export function downloadTemplateManifest({
	manifest,
}: {
	manifest: LyricslopTemplateManifest;
}): void {
	const content = JSON.stringify(manifest, null, 2);
	const blob = new Blob([content], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = `${manifest.template.name.trim().replaceAll(/[^a-z0-9]+/gi, "-").replaceAll(/^-|-$/g, "") || "lyricslop-template"}.lyricslop.json`;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
