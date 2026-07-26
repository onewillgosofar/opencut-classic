import type { LyricslopTemplateManifest } from "@/lyricslop/template/contracts";

export function getTemplateCompatibilityIssues({
	manifest,
}: {
	manifest: LyricslopTemplateManifest;
}): string[] {
	const issues: string[] = [];
	const scene = manifest.project.scenes.find((candidate) => candidate.isMain);
	if (!scene) return ["The template has no main scene."];
	const selectedFootageId =
		manifest.template.footageSlot?.kind === "timeline-video"
			? manifest.template.footageSlot.elementId
			: null;

	for (const track of scene.tracks.overlay) {
		if (track.type === "effect" || track.type === "graphic") {
			issues.push(
				`${track.name} uses a renderer primitive that V1 cannot export.`,
			);
			continue;
		}
		for (const element of track.elements) {
			if (
				element.animations ||
				("effects" in element && element.effects) ||
				("masks" in element && element.masks)
			) {
				issues.push(`${element.name} uses effects, masks or animation.`);
			}
			if (element.type === "text" && element.lyricslop?.role !== "cue") {
				issues.push(`${element.name} is not a Lyricslop lyric cue.`);
			}
			if (
				(element.type === "video" && element.id !== selectedFootageId) ||
				element.type === "image"
			) {
				issues.push(`${element.name} is an extra visual layer.`);
			}
		}
	}

	for (const track of scene.tracks.audio) {
		for (const element of track.elements) {
			if (element.lyricslop?.role !== "audio") {
				issues.push(`${element.name} is not the linked Lyricslop song audio.`);
			}
		}
	}

	return [...new Set(issues)];
}

export function getRequiredTemplateMediaIds({
	manifest,
}: {
	manifest: LyricslopTemplateManifest;
}): string[] {
	const mediaIds = new Set<string>();
	for (const scene of manifest.project.scenes) {
		for (const track of scene.tracks.audio) {
			for (const element of track.elements) {
				if (
					element.lyricslop?.role === "audio" &&
					element.sourceType === "upload"
				) {
					mediaIds.add(element.mediaId);
				}
			}
		}
	}
	return [...mediaIds];
}
