import { generateUUID } from "@/utils/id";
import type { TProject } from "@/project/types";
import {
	getRequiredTemplateMediaIds,
	getTemplateCompatibilityIssues,
} from "@/lyricslop/render/compatibility";
import { saveLockedTemplate } from "@/lyricslop/render/storage";
import type { LyricslopTemplateState } from "./contracts";
import { createTemplateManifest } from "./manifest";
import { saveTemplateState } from "./storage";

export function lockProjectAsTemplate({
	project,
	template,
}: {
	project: TProject;
	template: LyricslopTemplateState;
}): { templateId: string; template: LyricslopTemplateState } {
	if (!template.footageSlot) {
		throw new Error("Choose or reserve a footage slot before locking.");
	}
	const lockedTemplate: LyricslopTemplateState = {
		...template,
		name: template.name.trim() || project.metadata.name,
		status: "locked",
	};
	const manifest = createTemplateManifest({
		project,
		template: lockedTemplate,
	});
	const issues = getTemplateCompatibilityIssues({ manifest });
	if (issues.length > 0) {
		throw new Error(issues[0]);
	}
	saveTemplateState({
		projectId: project.metadata.id,
		state: lockedTemplate,
	});
	const templateId = generateUUID();
	saveLockedTemplate({
		template: {
			id: templateId,
			projectId: project.metadata.id,
			createdAt: new Date().toISOString(),
			manifest,
			requiredMediaIds: getRequiredTemplateMediaIds({ manifest }),
		},
	});
	return { templateId, template: lockedTemplate };
}
