"use client";

import { UpdateElementsCommand } from "@/commands";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useEditor } from "@/editor/use-editor";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import type { EditorCore } from "@/core";
import type { TextElement } from "@/timeline";
import { X } from "lucide-react";
import { useCallback } from "react";

type LyricStylePatch = {
	fontFamily?: string;
	fontSize?: number;
	color?: string;
	outlineColor?: string;
	outlineWidth?: number;
};

type LyricDisplay = {
	mode: "words" | "line";
	wordsPerDisplay?: number;
};

type LyricFormatting = {
	formatting?: "normal" | "lowercase" | "uppercase";
	showPunctuation?: boolean;
};

const TIKTOK_DEFAULT_STYLE: LyricStylePatch = {
	fontFamily: "TikTok Sans",
	fontSize: 8,
	color: "#ffffff",
	outlineColor: "#000000",
	outlineWidth: 1.2,
} as const;

const FONT_OPTIONS = ["TikTok Sans", "Arial", "Inter", "Georgia"] as const;

function getCueElements({
	editor,
	instanceId,
}: {
	editor: EditorCore;
	instanceId: string;
}): Array<{ trackId: string; element: TextElement }> {
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];

	return scene.tracks.overlay.flatMap((track) =>
		track.type === "text"
			? track.elements
					.filter(
						(element): element is TextElement =>
							element.type === "text" &&
							element.lyricslop?.role === "cue" &&
							element.lyricslop.instanceId === instanceId,
					)
					.map((element) => ({ trackId: track.id, element }))
			: [],
	);
}

export function LyricslopStylePanel({
	instanceId,
	onClose,
}: {
	instanceId: string;
	onClose: () => void;
}) {
	const editor = useEditor();
	const requestLyricSongEditor = useAssetsPanelStore(
		(state) => state.requestLyricSongEditor,
	);
	const getFirstCue = useCallback(
		(currentEditor: EditorCore) =>
			getCueElements({ editor: currentEditor, instanceId })[0]?.element ?? null,
		[instanceId],
	);
	const firstCue = useEditor(getFirstCue);

	const applyStyle = (patch: LyricStylePatch) => {
		const cues = getCueElements({ editor, instanceId });
		if (cues.length === 0) return;
		editor.command.execute({
			command: new UpdateElementsCommand({
				updates: cues.map(({ trackId, element }) => ({
					trackId,
					elementId: element.id,
					patch: { params: { ...element.params, ...patch } },
				})),
			}),
		});
	};

	const applyDisplay = (display: LyricDisplay) => {
		const cues = getCueElements({ editor, instanceId });
		if (cues.length === 0) return;
		editor.command.execute({
			command: new UpdateElementsCommand({
				updates: cues.flatMap(({ trackId, element }) => {
					if (!element.lyricslop) return [];
					return [
						{
							trackId,
							elementId: element.id,
							patch: {
								lyricslop: {
									...element.lyricslop,
									display,
								},
							},
						},
					];
				}),
			}),
		});
	};

	const applyFormatting = (formatting: LyricFormatting) => {
		const cues = getCueElements({ editor, instanceId });
		if (cues.length === 0) return;
		editor.command.execute({
			command: new UpdateElementsCommand({
				updates: cues.flatMap(({ trackId, element }) => {
					if (!element.lyricslop) return [];
					return [
						{
							trackId,
							elementId: element.id,
							patch: {
								lyricslop: {
									...element.lyricslop,
									...formatting,
								},
							},
						},
					];
				}),
			}),
		});
	};

	const fontFamily =
		typeof firstCue?.params.fontFamily === "string"
			? firstCue.params.fontFamily
			: TIKTOK_DEFAULT_STYLE.fontFamily;
	const fontSize =
		typeof firstCue?.params.fontSize === "number"
			? firstCue.params.fontSize
			: TIKTOK_DEFAULT_STYLE.fontSize;
	const outlineWidth =
		typeof firstCue?.params.outlineWidth === "number"
			? firstCue.params.outlineWidth
			: 0;
	const display = firstCue?.lyricslop?.display ?? {
		mode: "words" as const,
		wordsPerDisplay: 1,
	};
	const wordsPerDisplay = Math.max(1, display.wordsPerDisplay ?? 1);
	const formatting = firstCue?.lyricslop?.formatting ?? "normal";
	const showPunctuation = firstCue?.lyricslop?.showPunctuation ?? true;

	return (
		<div className="panel bg-background flex h-full flex-col overflow-hidden rounded-sm border">
			<div className="flex items-center justify-between border-b px-4 py-3">
				<div>
					<p className="text-sm font-medium">Lyric style</p>
					<p className="text-muted-foreground mt-0.5 text-xs">
						Applies to every word in this lyric song.
					</p>
				</div>
				<Button
					aria-label="Close lyric style settings"
					size="icon"
					variant="ghost"
					onClick={onClose}
				>
					<X className="size-4" />
				</Button>
			</div>

			<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
				<section className="space-y-2">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Preset
					</p>
					<Button
						className="w-full justify-start"
						variant="secondary"
						onClick={() => applyStyle(TIKTOK_DEFAULT_STYLE)}
					>
						TikTok default
					</Button>
					<p className="text-muted-foreground text-xs leading-5">
						TikTok Sans, white type, black outline. No effects.
					</p>
				</section>

				<div className="grid gap-2 text-sm">
					<span>Font family</span>
					<Select
						value={fontFamily}
						onValueChange={(value) => applyStyle({ fontFamily: value })}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{FONT_OPTIONS.map((font) => (
								<SelectItem key={font} value={font}>
									{font}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="grid grid-cols-2 gap-3 text-sm">
					<div className="grid gap-2">
						<span>Size</span>
						<Input
							aria-label="Lyric font size"
							min={1}
							max={30}
							step={0.5}
							type="number"
							value={fontSize}
							onChange={(event) => {
								const value = Number(event.target.value);
								if (Number.isFinite(value)) applyStyle({ fontSize: value });
							}}
						/>
					</div>
					<div className="grid gap-2">
						<span>Outline · black</span>
						<Input
							aria-label="Lyric outline width"
							min={0}
							max={8}
							step={0.1}
							type="number"
							value={outlineWidth}
							onChange={(event) => {
								const value = Number(event.target.value);
								if (Number.isFinite(value)) {
									applyStyle({ outlineColor: "#000000", outlineWidth: value });
								}
							}}
						/>
					</div>
				</div>

				<section className="border-t pt-5">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Display
					</p>
					<div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
						<div className="grid gap-2 text-sm">
							<span>Words at once</span>
							<Input
								aria-label="Words displayed at once"
								min={1}
								max={12}
								step={1}
								type="number"
								value={wordsPerDisplay}
								onChange={(event) => {
									const value = Math.round(Number(event.target.value));
									if (Number.isFinite(value)) {
										applyDisplay({
											mode: "words",
											wordsPerDisplay: Math.min(12, Math.max(1, value)),
										});
									}
								}}
							/>
						</div>
						<Button
							aria-pressed={display.mode === "line"}
							className="mb-0.5"
							size="sm"
							variant={display.mode === "line" ? "secondary" : "outline"}
							onClick={() => applyDisplay({ mode: "line" })}
						>
							Line
						</Button>
						<Button
							className="mb-0.5"
							size="sm"
							variant="outline"
							onClick={() => {
								const songId = firstCue?.lyricslop?.masterId;
								if (songId) requestLyricSongEditor(songId);
							}}
						>
							Edit lines
						</Button>
					</div>
					<p className="text-muted-foreground text-xs leading-5">
						Groups keep the individual word timing clips intact.
					</p>
				</section>

				<section className="border-t pt-5">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Formatting
					</p>
					<div className="mt-2 grid gap-2 text-sm">
						<span>Letter case</span>
						<Select
							value={formatting}
							onValueChange={(value) => {
								const nextFormatting =
									value === "lowercase" || value === "uppercase"
										? value
										: "normal";
								applyFormatting({ formatting: nextFormatting });
							}}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="normal">Normal</SelectItem>
								<SelectItem value="lowercase">lowercase</SelectItem>
								<SelectItem value="uppercase">ALL CAPS</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<label
						className="mt-3 flex cursor-pointer items-center gap-2 text-sm"
						htmlFor={`lyricslop-punctuation-${instanceId}`}
					>
						<Checkbox
							id={`lyricslop-punctuation-${instanceId}`}
							checked={showPunctuation}
							onCheckedChange={(checked) =>
								applyFormatting({ showPunctuation: checked === true })
							}
						/>
						Show punctuation
					</label>
				</section>
			</div>
		</div>
	);
}
