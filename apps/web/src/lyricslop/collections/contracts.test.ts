import { describe, expect, test } from "bun:test";
import type { LockedTemplateRecord } from "@/lyricslop/render/contracts";
import {
	RIGHTS_CONFIRMATION,
	SCOUT_PLATFORMS,
	createCollection,
} from "./contracts";

const template = {
	id: "template",
	projectId: "project",
	createdAt: "2026-07-27T00:00:00.000Z",
	requiredMediaIds: ["song"],
	manifest: { kind: "lyricslop-template", template: {}, project: {} },
} as unknown as LockedTemplateRecord;

describe("Lyricslop collections", () => {
	test("creates an artist-controlled public scout brief with every platform selected", () => {
		const collection = createCollection({ name: "Summer mood", template });
		expect(collection.template).toBe(template);
		expect(collection.brief.platforms).toEqual([...SCOUT_PLATFORMS]);
		expect(collection.brief.priority).toBe("visual");
		expect(collection.candidates).toEqual([]);
		expect(collection.batches).toEqual([]);
	});

	test("keeps the explicit rights acknowledgement available to the batch gate", () => {
		expect(RIGHTS_CONFIRMATION).toContain("erforderlichen Rechte");
		expect(RIGHTS_CONFIRMATION).toContain("veröffentlichen");
	});
});
