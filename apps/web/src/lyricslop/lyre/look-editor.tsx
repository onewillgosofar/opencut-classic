"use client";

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
import { useState } from "react";
import type { LyricLook, LyricDocument } from "./contracts";
import { DEFAULT_TIKTOK_LOOK } from "./contracts";

const FONT_OPTIONS = ["TikTok Sans", "Arial", "Inter", "Georgia"] as const;

interface LookEditorProps {
	document: LyricDocument;
	onUpdate: (look: LyricLook) => void;
}

/**
 * Lyre Look Editor: The ONLY human GUI for Nico.
 * 
 * Controls:
 * - Font family
 * - Font size
 * - Outline (width, always black)
 * - Display mode (words at once or full line)
 * - Text case transformation
 * - Show/hide punctuation
 */
export function LyreLookEditor({ document, onUpdate }: LookEditorProps) {
	const [look, setLook] = useState<LyricLook>(document.look);
	const [hasChanges, setHasChanges] = useState(false);
	
	const updateLook = (patch: Partial<LyricLook>) => {
		const updated = { ...look, ...patch };
		setLook(updated);
		setHasChanges(true);
	};
	
	const applyChanges = () => {
		onUpdate(look);
		setHasChanges(false);
	};
	
	const resetToTikTok = () => {
		setLook({ ...DEFAULT_TIKTOK_LOOK });
		setHasChanges(true);
	};
	
	return (
		<div className="flex h-full flex-col overflow-hidden rounded-sm border bg-background">
			{/* Header */}
			<div className="flex items-center justify-between border-b px-4 py-3">
				<div>
					<p className="text-sm font-medium">Lyric Look Editor</p>
					<p className="text-muted-foreground mt-0.5 text-xs">
						{document.song.name}
					</p>
				</div>
				{hasChanges && (
					<Button size="sm" onClick={applyChanges}>
						Apply Changes
					</Button>
				)}
			</div>
			
			{/* Controls */}
			<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
				{/* Preset */}
				<section className="space-y-2">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Preset
					</p>
					<Button
						className="w-full justify-start"
						variant="secondary"
						onClick={resetToTikTok}
					>
						TikTok default
					</Button>
					<p className="text-muted-foreground text-xs leading-5">
						TikTok Sans, white type, black outline. No effects.
					</p>
				</section>
				
				{/* Font Family */}
				<div className="grid gap-2 text-sm">
					<span>Font family</span>
					<Select
						value={look.fontFamily}
						onValueChange={(value) => updateLook({ fontFamily: value })}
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
				
				{/* Size & Outline */}
				<div className="grid grid-cols-2 gap-3 text-sm">
					<div className="grid gap-2">
						<span>Size</span>
						<Input
							aria-label="Font size"
							min={1}
							max={30}
							step={0.5}
							type="number"
							value={look.fontSize}
							onChange={(event) => {
								const value = Number(event.target.value);
								if (Number.isFinite(value)) {
									updateLook({ fontSize: value });
								}
							}}
						/>
					</div>
					<div className="grid gap-2">
						<span>Outline · black</span>
						<Input
							aria-label="Outline width"
							min={0}
							max={8}
							step={0.1}
							type="number"
							value={look.outlineWidth}
							onChange={(event) => {
								const value = Number(event.target.value);
								if (Number.isFinite(value)) {
									updateLook({ outlineWidth: value });
								}
							}}
						/>
					</div>
				</div>
				
				{/* Display Mode */}
				<section className="border-t pt-5">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Display
					</p>
					<div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
						<div className="grid gap-2 text-sm">
							<span>Words at once</span>
							<Input
								aria-label="Words displayed at once"
								min={1}
								max={12}
								step={1}
								type="number"
								value={look.displayMode === "words" ? (look.wordsPerDisplay || 1) : 1}
								disabled={look.displayMode === "line"}
								onChange={(event) => {
									const value = Math.round(Number(event.target.value));
									if (Number.isFinite(value)) {
										updateLook({
											displayMode: "words",
											wordsPerDisplay: Math.min(12, Math.max(1, value)),
										});
									}
								}}
							/>
						</div>
						<Button
							aria-pressed={look.displayMode === "line"}
							className="mb-0.5"
							size="sm"
							variant={look.displayMode === "line" ? "secondary" : "outline"}
							onClick={() => updateLook({ displayMode: "line" })}
						>
							Full line
						</Button>
					</div>
					<p className="text-muted-foreground mt-2 text-xs leading-5">
						Groups keep individual word timing clips intact.
					</p>
				</section>
				
				{/* Formatting */}
				<section className="border-t pt-5">
					<p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
						Formatting
					</p>
					<div className="mt-2 grid gap-2 text-sm">
						<span>Letter case</span>
						<Select
							value={look.textCase || "normal"}
							onValueChange={(value) => {
								const textCase =
									value === "lowercase" || value === "uppercase"
										? value
										: "normal";
								updateLook({ textCase });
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
						htmlFor="lyre-show-punctuation"
					>
						<Checkbox
							id="lyre-show-punctuation"
							checked={look.showPunctuation ?? true}
							onCheckedChange={(checked) =>
								updateLook({ showPunctuation: checked === true })
							}
						/>
						Show punctuation
					</label>
				</section>
			</div>
		</div>
	);
}
