import { isLockedTemplateRecord, type LockedTemplateRecord } from "./contracts";

const STORAGE_PREFIX = "lyricslop:locked-template:";

export function saveLockedTemplate({
	template,
}: {
	template: LockedTemplateRecord;
}) {
	window.localStorage.setItem(
		`${STORAGE_PREFIX}${template.id}`,
		JSON.stringify(template),
	);
}

export function loadLockedTemplate({
	id,
}: {
	id: string;
}): LockedTemplateRecord | null {
	try {
		const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${id}`);
		if (!raw) return null;
		const candidate: unknown = JSON.parse(raw);
		return isLockedTemplateRecord(candidate) ? candidate : null;
	} catch {
		return null;
	}
}
