"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Clapperboard, Download, LockKeyhole, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { useEditor } from "@/editor/use-editor";
import { createDefaultTemplateState, toFootageSlot, type LyricslopTemplateState } from "./contracts";
import { createTemplateManifest, downloadTemplateManifest } from "./manifest";
import { loadTemplateState, saveTemplateState } from "./storage";
import { loadTemplateDraft } from "@/lyricslop/lyrics/storage";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";

export function TemplateModeSheet() {
	const editor = useEditor();
	const project = useEditor((currentEditor) => currentEditor.project.getActiveOrNull());
	const selectedElements = useEditor((currentEditor) =>
		currentEditor.selection.getSelectedElements(),
	);
	const [open, setOpen] = useState(false);
	const [template, setTemplate] = useState<LyricslopTemplateState | null>(null);
	const [sourceDraft, setSourceDraft] = useState<ReturnType<typeof loadTemplateDraft>>(null);

	useEffect(() => {
		if (!project) return;
		const draft = loadTemplateDraft({ projectId: project.metadata.id });
		if (!draft) return;
		const savedTemplate = loadTemplateState({ projectId: project.metadata.id });
		if (savedTemplate?.lyricsTrackId) return;
		const trackId = insertCaptionChunksAsTextTrack({
			editor,
			captions: draft.cues.map((cue) => ({
				text: cue.text,
				startTime: Math.max(0, (cue.startMs - draft.audioStartMs) / 1000),
				duration: Math.max(0.04, (cue.endMs - cue.startMs) / 1000),
				style: {
					fontSize: 8,
					fontFamily: "Arial",
					fontWeight: "bold",
					textAlign: "center",
					placement: { verticalAlign: "middle" },
				},
			})),
		});
		if (!trackId) return;
		const nextTemplate = {
			...(savedTemplate ?? createDefaultTemplateState({ projectName: project.metadata.name })),
			lyricsTrackId: trackId,
		};
		saveTemplateState({ projectId: project.metadata.id, state: nextTemplate });
		toast.success("Timed lyrics added to the timeline.");
	}, [editor, project]);

	const handleOpenChange = (nextOpen: boolean) => {
		if (nextOpen && project) {
			setTemplate(
				loadTemplateState({ projectId: project.metadata.id }) ??
					createDefaultTemplateState({ projectName: project.metadata.name }),
			);
			setSourceDraft(loadTemplateDraft({ projectId: project.metadata.id }));
		}
		setOpen(nextOpen);
	};

	const selectedVideo = useMemo(() => {
		if (selectedElements.length !== 1) return null;
		const ref = selectedElements[0];
		if (!ref) return null;
		const match = editor.timeline.getElementsWithTracks({ elements: [ref] })[0];
		if (!match || match.element.type !== "video") return null;
		return { ref, label: match.element.name || "Footage clip" };
	}, [editor, selectedElements]);

	const updateTemplate = (updater: (current: LyricslopTemplateState) => LyricslopTemplateState) => {
		if (!project || !template) return;
		const next = updater(template);
		setTemplate(next);
		saveTemplateState({ projectId: project.metadata.id, state: next });
	};

	const assignFootageSlot = () => {
		if (!selectedVideo || !template) return;
		updateTemplate((current) => ({
			...current,
			footageSlot: toFootageSlot(selectedVideo),
			status: "draft",
		}));
		toast.success("Main footage slot set");
	};

	const lockAndExport = () => {
		if (!project || !template?.footageSlot) return;
		const lockedTemplate = {
			...template,
			name: template.name.trim() || project.metadata.name,
			status: "locked" as const,
		};
		updateTemplate(() => lockedTemplate);
		downloadTemplateManifest({
			manifest: createTemplateManifest({ project, template: lockedTemplate }),
		});
		toast.success("Template manifest exported", {
			description: "This version is ready for the Lyricslop compiler.",
		});
	};

	const status = template?.status === "locked" ? "Locked" : "Draft";

	return (
		<Sheet open={open} onOpenChange={handleOpenChange}>
			<SheetTrigger asChild>
				<Button variant="secondary" size="sm" className="gap-1.5" disabled={!project}>
					<Clapperboard className="size-3.5" />
					Template mode
				</Button>
			</SheetTrigger>
			<SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
				<SheetHeader className="border-b px-6 py-5 pr-12">
					<div className="flex items-center gap-2">
						<SheetTitle>Lyricslop template</SheetTitle>
						<Badge variant={template?.status === "locked" ? "default" : "secondary"}>
							{status}
						</Badge>
					</div>
					<SheetDescription>
						Build the edit freely. Mark exactly one video clip as the footage slot that gets swapped for every new promo render.
					</SheetDescription>
				</SheetHeader>

				{template && project ? (
					<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
						{sourceDraft ? (
							<div className="space-y-1 rounded-lg border bg-muted/30 p-4">
								<div className="text-sm font-medium">Lyrics source: {sourceDraft.section.label}</div>
								<p className="text-muted-foreground text-xs leading-5">
									{sourceDraft.lines.length} artist lines · {(sourceDraft.audioEndMs - sourceDraft.audioStartMs) / 1000}s song range. Import the local song, then build the visual template around this locked lyric timing.
								</p>
							</div>
						) : null}
						<div className="space-y-2">
							<label className="text-sm font-medium" htmlFor="template-name">
								Template name
							</label>
							<Input
								id="template-name"
								value={template.name}
								onChange={(event) =>
									updateTemplate((current) => ({
										...current,
										name: event.target.value,
										status: "draft",
									}))
								}
							/>
						</div>

						<div className="space-y-3 rounded-lg border bg-muted/30 p-4">
							<div className="flex items-center gap-2">
								<Video className="size-4 text-muted-foreground" />
								<div className="text-sm font-medium">Main footage slot</div>
							</div>
							<p className="text-muted-foreground text-xs leading-5">
								Select a video clip in the OpenCut timeline, then mark it as the clip Lyricslop may replace in batch production.
							</p>
							{template.footageSlot ? (
								<div className="flex items-center gap-2 text-sm">
									<Check className="size-4 text-emerald-500" />
									<span className="truncate">{template.footageSlot.label}</span>
								</div>
							) : (
								<p className="text-muted-foreground text-sm">No footage slot selected.</p>
							)}
							<Button className="w-full" variant="secondary" onClick={assignFootageSlot} disabled={!selectedVideo}>
								Use selected clip as footage slot
							</Button>
							{!selectedVideo && (
								<p className="text-muted-foreground text-xs">
									Select one video clip in the timeline to enable this action.
								</p>
							)}
						</div>

						<div className="space-y-2 rounded-lg border p-4">
							<div className="text-sm font-medium">What gets frozen</div>
							<ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs leading-5">
								<li>Timeline cuts, text styling, transforms and project canvas settings</li>
								<li>The selected footage-slot identity — nothing else is eligible for replacement</li>
								<li>A versioned JSON manifest for the Remotion compiler</li>
							</ul>
						</div>

						<div className="mt-auto border-t pt-5">
							<Button className="w-full gap-2" onClick={lockAndExport} disabled={!template.footageSlot}>
								<LockKeyhole className="size-4" />
								Lock & export manifest
								<Download className="size-4" />
							</Button>
							<p className="text-muted-foreground mt-2 text-center text-xs">
								The editor remains editable; this downloaded manifest is an immutable template version.
							</p>
						</div>
					</div>
				) : null}
			</SheetContent>
		</Sheet>
	);
}
