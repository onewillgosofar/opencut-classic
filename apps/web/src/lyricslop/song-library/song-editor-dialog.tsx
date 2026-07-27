"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
	PencilLine,
	Redo2,
	Scissors,
	Sparkles,
	Trash2,
	Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { generateUUID } from "@/utils/id";
import type {
	LyricSectionKind,
	LyricSong,
	LyricSongSection,
} from "./contracts";
import { makeSectionName, sectionColor } from "./contracts";
import { realignLyricSong } from "./transcribe";
import {
	createSection,
	getSectionDisplayColor,
	getSectionDisplayName,
	getSectionForLine,
	getSectionLineIds,
	normalizeSections,
	reviseLyricSong,
	splitSectionAtLine,
} from "./structure";

const KINDS: { value: LyricSectionKind; label: string }[] = [
	{ value: "hook", label: "Hook" },
	{ value: "verse", label: "Verse" },
	{ value: "intro", label: "Intro" },
	{ value: "outro", label: "Outro" },
	{ value: "bridge", label: "Bridge" },
	{ value: "custom", label: "Custom" },
];

function LyricLineEditor({
	value,
	onChange,
	onSplitLine,
	shouldFocus,
}: {
	value: string;
	onChange: (value: string) => void;
	onSplitLine: (args: { text: string; cursorPosition: number }) => void;
	shouldFocus: boolean;
}) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		const textarea = textareaRef.current;
		if (!textarea) return;
		textarea.style.height = "0px";
		textarea.style.height = `${textarea.scrollHeight}px`;
	}, [value]);

	useEffect(() => {
		if (shouldFocus) textareaRef.current?.focus();
	}, [shouldFocus]);

	return (
		<textarea
			ref={textareaRef}
			rows={1}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onKeyDown={(event) => {
				if (event.key !== "Enter" || event.shiftKey) return;
				event.preventDefault();
				onSplitLine({
					text: event.currentTarget.value,
					cursorPosition: event.currentTarget.selectionStart,
				});
			}}
			className="min-h-9 w-full flex-1 resize-none overflow-hidden border-0 bg-transparent px-1 py-2 text-sm leading-5 shadow-none outline-none placeholder:text-muted-foreground focus-visible:ring-0"
			aria-label="Lyric line"
		/>
	);
}

export function SongEditorDialog({
	song,
	open,
	onOpenChange,
	onSongChange,
	primaryAction,
}: {
	song: LyricSong | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSongChange: (song: LyricSong) => Promise<void> | void;
	primaryAction?: {
		label: string;
		onAction: (song: LyricSong) => Promise<void> | void;
	};
}) {
	const [draft, setDraft] = useState<LyricSong | null>(song);
	const [busy, setBusy] = useState(false);
	const [selectedLines, setSelectedLines] = useState<string[]>([]);
	const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(
		null,
	);
	const [pendingLineFocusId, setPendingLineFocusId] = useState<string | null>(
		null,
	);
	const [sectionKind, setSectionKind] = useState<LyricSectionKind>("hook");
	const [customName, setCustomName] = useState("");
	const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
	const [undoStack, setUndoStack] = useState<LyricSong[]>([]);
	const [redoStack, setRedoStack] = useState<LyricSong[]>([]);

	const selectionLabel = useMemo(() => {
		if (!draft || selectedLines.length === 0) return "No lines selected";
		const indices = selectedLines
			.map((lineId) => draft.lines.findIndex((line) => line.id === lineId))
			.filter((index) => index >= 0)
			.sort((left, right) => left - right);
		const from = String(indices[0] + 1).padStart(2, "0");
		const to = String(indices[indices.length - 1] + 1).padStart(2, "0");
		return `Lines ${from}${from === to ? "" : `–${to}`} selected`;
	}, [draft, selectedLines]);

	const activeSection = useMemo(
		() => draft?.sections.find((section) => section.id === activeSectionId),
		[draft, activeSectionId],
	);

	const commit = async ({
		next,
		recordHistory = true,
	}: {
		next: LyricSong;
		recordHistory?: boolean;
	}) => {
		if (recordHistory && draft) {
			setUndoStack((current) => [...current, draft].slice(-100));
			setRedoStack([]);
		}
		setDraft(next);
		await onSongChange(next);
	};

	const undoLyrics = async () => {
		const previous = undoStack.at(-1);
		if (!draft || !previous) return;
		setUndoStack((current) => current.slice(0, -1));
		setRedoStack((current) => [...current, draft].slice(-100));
		setDraft(previous);
		await onSongChange(previous);
	};

	const redoLyrics = async () => {
		const next = redoStack.at(-1);
		if (!draft || !next) return;
		setRedoStack((current) => current.slice(0, -1));
		setUndoStack((current) => [...current, draft].slice(-100));
		setDraft(next);
		await onSongChange(next);
	};

	const updateLine = async ({
		lineId,
		text,
	}: {
		lineId: string;
		text: string;
	}) => {
		if (!draft) return;
		await commit({
			next: reviseLyricSong({
				song: draft,
				update: {
					status: "review",
					lines: draft.lines.map((line) =>
						line.id === lineId ? { ...line, text } : line,
					),
				},
			}),
		});
	};

	const splitLineAtCursor = async ({
		lineId,
		text,
		cursorPosition,
	}: {
		lineId: string;
		text: string;
		cursorPosition: number;
	}) => {
		if (!draft) return;
		const index = draft.lines.findIndex((line) => line.id === lineId);
		if (index === -1) return;
		const currentLine = draft.lines[index];
		const leftText = text.slice(0, cursorPosition).trimEnd();
		const rightText = text.slice(cursorPosition).trimStart();
		const leftWordCount = leftText.trim()
			? leftText.trim().split(/\s+/).length
			: 0;
		const splitWordIndex = Math.min(
			currentLine.wordIds.length,
			Math.max(0, leftWordCount),
		);
		const newLine = {
			id: generateUUID(),
			text: rightText,
			wordIds: currentLine.wordIds.slice(splitWordIndex),
		};
		await commit({
			next: reviseLyricSong({
				song: draft,
				update: {
					status: "review",
					lines: [
						...draft.lines.slice(0, index),
						{
							...currentLine,
							text: leftText,
							wordIds: currentLine.wordIds.slice(0, splitWordIndex),
						},
						newLine,
						...draft.lines.slice(index + 1),
					],
					sections: draft.sections.map((section) => ({
						...section,
						...(section.endLineId === lineId ? { endLineId: newLine.id } : {}),
					})),
				},
			}),
		});
		setPendingLineFocusId(newLine.id);
		setSelectedLines([newLine.id]);
		setSelectionAnchorId(newLine.id);
	};

	const deleteLine = async ({ lineId }: { lineId: string }) => {
		if (!draft || draft.lines.length <= 1) return;
		const index = draft.lines.findIndex((line) => line.id === lineId);
		if (index === -1) return;
		const previousLine = draft.lines[index - 1];
		const nextLine = draft.lines[index + 1];
		const lines = draft.lines.filter((line) => line.id !== lineId);
		const sections = draft.sections.flatMap((section) => {
			if (section.startLineId === lineId && section.endLineId === lineId) {
				return [];
			}
			const startLineId =
				section.startLineId === lineId ? nextLine?.id : section.startLineId;
			const endLineId =
				section.endLineId === lineId ? previousLine?.id : section.endLineId;
			if (!startLineId || !endLineId) return [];
			return [{ ...section, startLineId, endLineId }];
		});
		await commit({
			next: reviseLyricSong({
				song: draft,
				update: { lines, sections, status: "review" },
			}),
		});
		const focusLineId = nextLine?.id ?? previousLine?.id ?? null;
		setPendingLineFocusId(focusLineId);
		setSelectedLines(focusLineId ? [focusLineId] : []);
		setSelectionAnchorId(focusLineId);
	};

	const selectLineRange = ({
		lineId,
		shiftKey,
	}: {
		lineId: string;
		shiftKey: boolean;
	}) => {
		if (!draft) return;
		setActiveSectionId(null);
		if (!shiftKey || !selectionAnchorId) {
			setSelectionAnchorId(lineId);
			setSelectedLines([lineId]);
			return;
		}
		const anchorIndex = draft.lines.findIndex(
			(line) => line.id === selectionAnchorId,
		);
		const targetIndex = draft.lines.findIndex((line) => line.id === lineId);
		if (anchorIndex === -1 || targetIndex === -1) return;
		const [start, end] = [anchorIndex, targetIndex].sort(
			(left, right) => left - right,
		);
		setSelectedLines(draft.lines.slice(start, end + 1).map((line) => line.id));
	};

	const addSection = async () => {
		if (!draft || selectedLines.length === 0) return;
		try {
			const sections = createSection({
				song: draft,
				kind: sectionKind,
				customName,
				lineIds: selectedLines,
			});
			await commit({
				next: reviseLyricSong({ song: draft, update: { sections } }),
			});
			setSelectedLines([]);
			setSelectionAnchorId(null);
			setCustomName("");
			setActiveSectionId(null);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not save section.",
			);
		}
	};

	const selectSectionForEditing = ({
		section,
	}: {
		section: LyricSongSection;
	}) => {
		if (!draft) return;
		const lineIds = getSectionLineIds({ song: draft, section });
		setActiveSectionId(section.id);
		setSelectedLines(lineIds);
		setSelectionAnchorId(section.startLineId);
		setSectionKind(section.kind);
		setCustomName(section.kind === "custom" ? section.name : "");
	};

	const updateActiveSectionKind = async ({
		kind,
	}: {
		kind: LyricSectionKind;
	}) => {
		if (!draft || !activeSection) return;
		const nextName =
			kind === "custom"
				? customName.trim() ||
					getSectionDisplayName({ song: draft, section: activeSection })
				: activeSection.name;
		const sections = normalizeSections({
			song: draft,
			sections: draft.sections.map((section) =>
				section.id === activeSection.id
					? {
							...section,
							kind,
							name: nextName,
						}
					: section,
			),
		});
		await commit({
			next: reviseLyricSong({ song: draft, update: { sections } }),
		});
		setSectionKind(kind);
		setCustomName(kind === "custom" ? nextName : "");
	};

	const updateActiveCustomName = async () => {
		if (!draft || !activeSection || activeSection.kind !== "custom") return;
		const name = customName.trim();
		if (!name) return;
		const sections = normalizeSections({
			song: draft,
			sections: draft.sections.map((section) =>
				section.id === activeSection.id ? { ...section, name } : section,
			),
		});
		await commit({
			next: reviseLyricSong({ song: draft, update: { sections } }),
		});
	};

	const splitActiveSection = async ({
		afterLineId,
	}: {
		afterLineId: string;
	}) => {
		if (!draft || !activeSection) return;
		try {
			const sections = splitSectionAtLine({
				song: draft,
				sectionId: activeSection.id,
				afterLineId,
			});
			const leftSection = sections.find(
				(section) => section.startLineId === activeSection.startLineId,
			);
			await commit({
				next: reviseLyricSong({ song: draft, update: { sections } }),
			});
			if (leftSection) selectSectionForEditing({ section: leftSection });
			toast.success("Section split into independent variants.");
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not split section.",
			);
		}
	};

	const removeActiveSection = async () => {
		if (!draft || !activeSection) return;
		const sections = draft.sections.filter(
			(section) => section.id !== activeSection.id,
		);
		await commit({
			next: reviseLyricSong({
				song: draft,
				update: { sections: normalizeSections({ song: draft, sections }) },
			}),
		});
		setActiveSectionId(null);
		setSelectedLines([]);
		setSelectionAnchorId(null);
	};

	const realign = async () => {
		if (!draft) return;
		setBusy(true);
		try {
			const alignment = await realignLyricSong({ song: draft });
			const next = reviseLyricSong({
				song: draft,
				update: {
					...alignment,
					status: "ready",
					sections: normalizeSections({
						song: draft,
						sections: draft.sections,
					}),
				},
			});
			await commit({ next });
			toast.success("Artist lyrics and word timings are aligned.");
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not re-align lyric timings.",
			);
		} finally {
			setBusy(false);
		}
	};

	if (!draft) return null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				className="h-[min(760px,calc(100vh-3rem))] max-w-5xl grid-rows-[auto_1fr_auto] overflow-hidden"
				onKeyDown={(event) => {
					if (!(event.metaKey || event.ctrlKey)) return;
					const key = event.key.toLowerCase();
					const shouldUndo = key === "z" && !event.shiftKey;
					const shouldRedo =
						(key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey);
					if (!shouldUndo && !shouldRedo) return;
					event.preventDefault();
					if (shouldRedo) void redoLyrics();
					else void undoLyrics();
				}}
			>
				<DialogHeader>
					<div className="flex items-center gap-2">
						<DialogTitle>{draft.name} — Lyric editor</DialogTitle>
						<span
							className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${draft.status === "ready" ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}
						>
							{draft.status}
						</span>
					</div>
					<DialogDescription>
						Correct the artist text, make Lines with Enter and mark the song
						structure. Re-align once the words are final.
					</DialogDescription>
				</DialogHeader>

				<DialogBody className="min-h-0 overflow-hidden p-0">
					<div className="grid min-h-0 flex-1 grid-cols-[1fr_280px]">
						<div className="min-h-0 overflow-y-auto border-r p-5">
							<div className="mb-5 flex items-center justify-between gap-4 border-b pb-4">
								<div>
									<div className="flex items-center gap-2 text-sm font-medium">
										<PencilLine className="size-4" />
										Karaoke lyrics
									</div>
									<p className="text-xs text-muted-foreground">
										Click a line number, then Shift-click another to select a
										complete range.
									</p>
								</div>
								<div className="text-right">
									<div className="text-xs font-medium">{selectionLabel}</div>
									<div className="mt-1 text-xs text-muted-foreground">
										{draft.lines.length} total lines
									</div>
								</div>
							</div>

							<div className="flex h-10 items-center justify-end gap-1 border-b px-1">
								<Button
									className="mr-auto"
									disabled={busy}
									size="sm"
									variant="outline"
									onClick={() => void realign()}
								>
									<Sparkles className="size-3.5" />
									{busy ? "Aligning…" : "Re-align timings"}
								</Button>
								<Button
									aria-label="Undo lyric change"
									disabled={undoStack.length === 0}
									size="icon"
									variant="ghost"
									onClick={() => void undoLyrics()}
								>
									<Undo2 className="size-4" />
								</Button>
								<Button
									aria-label="Redo lyric change"
									disabled={redoStack.length === 0}
									size="icon"
									variant="ghost"
									onClick={() => void redoLyrics()}
								>
									<Redo2 className="size-4" />
								</Button>
							</div>

							<div className="space-y-0.5">
								{draft.lines.map((line, index) => {
									const lineSection = getSectionForLine({
										song: draft,
										lineId: line.id,
									});
									const isActiveSectionLine =
										lineSection?.id === activeSectionId;
									const displayColor = lineSection
										? getSectionDisplayColor({
												song: draft,
												section: lineSection,
											})
										: undefined;
									return (
										<div
											key={line.id}
											className={`group flex min-h-10 items-center border-l-2 px-2 transition-colors ${selectedLines.includes(line.id) ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/60"}`}
											style={
												displayColor
													? {
															borderLeftColor: displayColor,
															backgroundColor: `color-mix(in srgb, ${displayColor} 9%, transparent)`,
														}
													: undefined
											}
										>
											<button
												type="button"
												className="w-8 shrink-0 text-left font-mono text-xs text-muted-foreground transition-colors group-hover:text-foreground"
												onClick={(event) =>
													selectLineRange({
														lineId: line.id,
														shiftKey: event.shiftKey,
													})
												}
											>
												{String(index + 1).padStart(2, "0")}
											</button>
											{lineSection?.startLineId === line.id && displayColor && (
												<span
													className="mr-2 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
													style={{ backgroundColor: displayColor }}
												>
													{getSectionDisplayName({
														song: draft,
														section: lineSection,
													})}
												</span>
											)}
											<LyricLineEditor
												value={line.text}
												onChange={(text) =>
													void updateLine({ lineId: line.id, text })
												}
												onSplitLine={({ text, cursorPosition }) =>
													void splitLineAtCursor({
														lineId: line.id,
														text,
														cursorPosition,
													})
												}
												shouldFocus={pendingLineFocusId === line.id}
											/>
											{isActiveSectionLine &&
												activeSection &&
												line.id !== activeSection.endLineId && (
													<Button
														aria-label={`Split ${getSectionDisplayName({ song: draft, section: activeSection })} after line ${index + 1}`}
														className="mr-1 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
														size="sm"
														variant="outline"
														onClick={() =>
															void splitActiveSection({ afterLineId: line.id })
														}
													>
														<Scissors className="size-3" />
														Split here
													</Button>
												)}
											<Button
												aria-label={`Delete lyric line ${index + 1}`}
												className="ml-1 shrink-0 text-muted-foreground hover:text-destructive"
												disabled={draft.lines.length <= 1}
												size="icon"
												variant="ghost"
												onClick={() => void deleteLine({ lineId: line.id })}
											>
												<Trash2 className="size-3.5" />
											</Button>
										</div>
									);
								})}
							</div>
						</div>

						<aside className="overflow-y-auto bg-muted/30 p-5">
							<div className="mb-2 text-sm font-medium">
								Mark selected lines
							</div>
							<p className="mb-4 text-xs text-muted-foreground">
								Choose consecutive lines, select the section type and save it.
								Section edits keep valid word timings.
							</p>
							<div className="flex flex-wrap gap-2">
								{KINDS.map((kind) => (
									<Button
										key={kind.value}
										size="sm"
										variant="outline"
										onClick={() => setSectionKind(kind.value)}
										style={
											sectionKind === kind.value
												? {
														backgroundColor: sectionColor({
															kind: kind.value,
														}),
														borderColor: sectionColor({ kind: kind.value }),
														color: "white",
													}
												: undefined
										}
									>
										{kind.label}
									</Button>
								))}
							</div>
							{sectionKind === "custom" && (
								<Input
									className="mt-2 h-8"
									placeholder="Section name"
									value={customName}
									onChange={(event) => setCustomName(event.target.value)}
								/>
							)}
							<Button
								className="mt-3"
								size="sm"
								onClick={() => void addSection()}
								disabled={selectedLines.length === 0}
							>
								Save{" "}
								{sectionKind === "custom"
									? "custom section"
									: makeSectionName({
											kind: sectionKind,
											sections: draft.sections,
											customName,
										})}
							</Button>

							{draft.sections.length > 0 && (
								<div className="mt-6 space-y-2">
									<div className="text-xs font-medium text-muted-foreground">
										Saved structure
									</div>
									{draft.sections.map((section: LyricSongSection) => (
										<Button
											key={section.id}
											className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-left text-xs"
											variant={
												activeSectionId === section.id ? "secondary" : "outline"
											}
											onClick={() => selectSectionForEditing({ section })}
										>
											<span
												className="size-2 rounded-full"
												style={{
													backgroundColor: getSectionDisplayColor({
														song: draft,
														section,
													}),
												}}
											/>
											<span className="font-medium">
												{getSectionDisplayName({ song: draft, section })}
											</span>
										</Button>
									))}
								</div>
							)}

							{activeSection && (
								<div className="mt-6 border-t pt-5">
									<div className="text-sm font-medium">
										Editing{" "}
										{getSectionDisplayName({
											song: draft,
											section: activeSection,
										})}
									</div>
									<p className="mt-1 text-xs text-muted-foreground">
										Hover an internal line boundary on the left to split this
										into separate variants. Timings stay exactly as they are.
									</p>
									<div className="mt-3 flex flex-wrap gap-2">
										{KINDS.map((kind) => (
											<Button
												key={kind.value}
												size="sm"
												variant="outline"
												onClick={() =>
													void updateActiveSectionKind({ kind: kind.value })
												}
												style={
													activeSection.kind === kind.value
														? {
																backgroundColor: getSectionDisplayColor({
																	song: draft,
																	section: activeSection,
																}),
																borderColor: getSectionDisplayColor({
																	song: draft,
																	section: activeSection,
																}),
																color: "white",
															}
														: undefined
												}
											>
												{kind.label}
											</Button>
										))}
									</div>
									{activeSection.kind === "custom" && (
										<div className="mt-3 flex gap-2">
											<Input
												className="h-8"
												placeholder="Section name"
												value={customName}
												onChange={(event) => setCustomName(event.target.value)}
											/>
											<Button
												size="sm"
												onClick={() => void updateActiveCustomName()}
											>
												Rename
											</Button>
										</div>
									)}
									<Button
										className="mt-3"
										size="sm"
										variant="outline"
										onClick={() => void removeActiveSection()}
									>
										<Trash2 className="size-3.5" />
										Remove section
									</Button>
								</div>
							)}
						</aside>
					</div>
				</DialogBody>

				<DialogFooter className="justify-between">
					<p className="mr-auto max-w-md text-xs text-muted-foreground">
						{draft.status === "ready"
							? "Ready: artist text and word timings match."
							: "Draft saved locally. Re-align before creating a template."}
					</p>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Save draft
					</Button>
					{primaryAction && (
						<Button
							disabled={busy || draft.status !== "ready"}
							onClick={() => void primaryAction.onAction(draft)}
						>
							{primaryAction.label}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
