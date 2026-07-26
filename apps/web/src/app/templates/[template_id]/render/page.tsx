"use client";

import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { RenderWorkspace } from "@/lyricslop/render/render-workspace";
import { loadLockedTemplate } from "@/lyricslop/render/storage";
import type { LockedTemplateRecord } from "@/lyricslop/render/contracts";

const LOADING_TEMPLATE = Symbol("loading-template");
const subscribeToLocalTemplate = () => () => undefined;
const templateSnapshotCache = new Map<string, LockedTemplateRecord | null>();

function getCachedTemplateSnapshot({ id }: { id: string }) {
	if (!templateSnapshotCache.has(id)) {
		templateSnapshotCache.set(id, loadLockedTemplate({ id }));
	}
	return templateSnapshotCache.get(id) ?? null;
}

export default function TemplateRenderPage() {
	const params = useParams();
	const templateId =
		typeof params.template_id === "string" ? params.template_id : "";
	const template = useSyncExternalStore<
		LockedTemplateRecord | null | typeof LOADING_TEMPLATE
	>(
		subscribeToLocalTemplate,
		() => getCachedTemplateSnapshot({ id: templateId }),
		() => LOADING_TEMPLATE,
	);

	if (template === LOADING_TEMPLATE) {
		return (
			<main className="grid min-h-screen place-items-center bg-background p-6 text-center">
				<p className="text-sm text-muted-foreground">Loading local template…</p>
			</main>
		);
	}

	if (!template) {
		return (
			<main className="grid min-h-screen place-items-center bg-background p-6 text-center">
				<div>
					<p className="text-sm text-muted-foreground">Lyricslop render</p>
					<h1 className="mt-2 text-2xl font-semibold">
						This local template is no longer available.
					</h1>
					<p className="mt-2 text-muted-foreground">
						Return to Studio and lock the template again.
					</p>
				</div>
			</main>
		);
	}
	return <RenderWorkspace template={template} />;
}
