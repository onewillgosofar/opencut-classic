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

export function listLockedTemplates(): LockedTemplateRecord[] {
	const templates: LockedTemplateRecord[] = [];
	for (let index = 0; index < window.localStorage.length; index += 1) {
		const key = window.localStorage.key(index);
		if (!key?.startsWith(STORAGE_PREFIX)) continue;
		try {
			const raw = window.localStorage.getItem(key);
			if (!raw) continue;
			const candidate: unknown = JSON.parse(raw);
			if (isLockedTemplateRecord(candidate)) templates.push(candidate);
		} catch {
			// A corrupt local entry must not hide the rest of the library.
		}
	}
	return templates.sort((left, right) =>
		right.createdAt.localeCompare(left.createdAt),
	);
}
