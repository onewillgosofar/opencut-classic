"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { PanelView } from "./base-panel";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { toast } from "sonner";
import { generateUUID } from "@/utils/id";
import {
	makeSectionName,
	sectionColor,
	type LyricSectionKind,
	type LyricSong,
	type LyricSongSection,
} from "@/lyricslop/song-library/contracts";
import {
	listLyricSongs,
	saveLyricSong,
} from "@/lyricslop/song-library/storage";
import {
	realignLyricSong,
	transcribeLyricSong,
} from "@/lyricslop/song-library/transcribe";
import { insertLyricSongIntoTimeline } from "@/lyricslop/song-library/insert";
import { Pencil, Redo2, Sparkles, Trash2, Undo2 } from "lucide-react";
import { useAssetsPanelStore } from "../assets-panel-store";

const KINDS: { value: LyricSectionKind; label: string }[] = [
	{ value: "hook", label: "Hook" },
	{ value: "verse", label: "Verse" },
	{ value: "intro", label: "Intro" },
	{ value: "outro", label: "Outro" },
	{ value: "bridge", label: "Bridge" },
	{ value: "custom", label: "Custom" },
];

function revise({
	song,
	update,
}: {
	song: LyricSong;
	update: Partial<LyricSong>;
}): LyricSong {
	return {
		...song,
		...update,
		masterVersion: song.masterVersion + 1,
		updatedAt: new Date().toISOString(),
	};
}

function getSectionForLine({
	song,
	lineId,
}: {
	song: LyricSong;
	lineId: string;
}) {
	const lineIndex = song.lines.findIndex((line) => line.id === lineId);
	return song.sections.find((section) => {
		const startIndex = song.lines.findIndex(
			(line) => line.id === section.startLineId,
		);
		const endIndex = song.lines.findIndex(
			(line) => line.id === section.endLineId,
		);
		return lineIndex >= startIndex && lineIndex <= endIndex;
	});
}

function getSectionOccurrence({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): number {
	return (
		[...song.sections]
			.sort(
				(left, right) =>
					song.lines.findIndex((line) => line.id === left.startLineId) -
					song.lines.findIndex((line) => line.id === right.startLineId),
			)
			.filter((candidate) => candidate.kind === section.kind)
			.findIndex((candidate) => candidate.id === section.id) + 1
	);
}

function getSectionDisplayName({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): string {
	if (section.kind === "custom") return section.name;
	const label = `${section.kind.slice(0, 1).toUpperCase()}${section.kind.slice(1)}`;
	return `${label} ${getSectionOccurrence({ song, section })}`;
}

function getSectionDisplayColor({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): string {
	return sectionColor({
		kind: section.kind,
		occurrence: getSectionOccurrence({ song, section }),
	});
}

function normalizeSections({
	song,
	sections,
}: {
	song: LyricSong;
	sections: LyricSongSection[];
}): LyricSongSection[] {
	const draft = { ...song, sections };
	return [...sections]
		.sort(
			(left, right) =>
				draft.lines.findIndex((line) => line.id === left.startLineId) -
				draft.lines.findIndex((line) => line.id === right.startLineId),
		)
		.map((section) => {
			const occurrence = getSectionOccurrence({ song: draft, section });
			return {
				...section,
				name:
					section.kind === "custom"
						? section.name
						: getSectionDisplayName({ song: draft, section }),
				color: sectionColor({ kind: section.kind, occurrence }),
			};
		});
}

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

export function LyricSongsView() {
	const editor = useEditor();
	const activeProject = useEditor((state) => state.project.getActive());
	const mediaAssets = useEditor((state) => state.media.getAssets());
	const inputRef = useRef<HTMLInputElement>(null);
	const [songs, setSongs] = useState<LyricSong[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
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
	const [isEditorOpen, setIsEditorOpen] = useState(false);
	const [undoStack, setUndoStack] = useState<LyricSong[]>([]);
	const [redoStack, setRedoStack] = useState<LyricSong[]>([]);
	const requestedLyricSongEditorId = useAssetsPanelStore(
		(state) => state.requestedLyricSongEditorId,
	);
	const clearRequestedLyricSongEditor = useAssetsPanelStore(
		(state) => state.clearRequestedLyricSongEditor,
	);

	const effectiveSelectedId = requestedLyricSongEditorId ?? selectedId;
	const selected = useMemo(
		() => songs.find((song) => song.id === effectiveSelectedId) ?? null,
		[effectiveSelectedId, songs],
	);
	const selectionLabel = useMemo(() => {
		if (!selected || selectedLines.length === 0) return "No lines selected";
		const indices = selectedLines
			.map((lineId) => selected.lines.findIndex((line) => line.id === lineId))
			.filter((index) => index >= 0)
			.sort((a, b) => a - b);
		const from = String(indices[0] + 1).padStart(2, "0");
		const to = String(indices[indices.length - 1] + 1).padStart(2, "0");
		return `Lines ${from}${from === to ? "" : `–${to}`} selected`;
	}, [selected, selectedLines]);
	useEffect(() => {
		void listLyricSongs()
			.then(setSongs)
			.catch(() => toast.error("Could not load lyric song library."));
	}, []);
	const persist = async ({
		next,
		recordHistory = true,
	}: {
		next: LyricSong;
		recordHistory?: boolean;
	}) => {
		if (recordHistory && selected?.id === next.id) {
			setUndoStack((current) => [...current, selected].slice(-100));
			setRedoStack([]);
		}
		setSongs((current) =>
			current.map((song) => (song.id === next.id ? next : song)),
		);
		await saveLyricSong(next);
	};

	const canUndo = Boolean(selected && undoStack.at(-1)?.id === selected.id);
	const canRedo = Boolean(selected && redoStack.at(-1)?.id === selected.id);
	const undoLyrics = async () => {
		const previous = undoStack.at(-1);
		if (!selected || !previous || previous.id !== selected.id) return;
		setUndoStack((current) => current.slice(0, -1));
		setRedoStack((current) => [...current, selected].slice(-100));
		setSongs((current) =>
			current.map((song) => (song.id === previous.id ? previous : song)),
		);
		await saveLyricSong(previous);
	};
	const redoLyrics = async () => {
		const next = redoStack.at(-1);
		if (!selected || !next || next.id !== selected.id) return;
		setRedoStack((current) => current.slice(0, -1));
		setUndoStack((current) => [...current, selected].slice(-100));
		setSongs((current) =>
			current.map((song) => (song.id === next.id ? next : song)),
		);
		await saveLyricSong(next);
	};

	const importSong = async (file: File) => {
		if (!activeProject)
			return toast.error("Open a project before importing a lyric song.");
		setBusy(true);
		try {
			const [asset] = await processMediaAssets({ files: [file] });
			if (!asset || asset.type !== "audio")
				throw new Error("That file is not a usable audio file.");
			const song = await transcribeLyricSong({
				file,
				durationMs: Math.round((asset.duration ?? 0) * 1000),
			});
			await saveLyricSong(song);
			setSongs((current) => [song, ...current]);
			setSelectedId(song.id);
			toast.success(
				"Lyrics scanned. Select the song and use the pencil to open its editor.",
			);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Lyric import failed.",
			);
		} finally {
			setBusy(false);
		}
	};

	const updateLine = async ({
		lineId,
		text,
	}: {
		lineId: string;
		text: string;
	}) => {
		if (!selected) return;
		await persist({
			next: revise({
				song: selected,
				update: {
					lines: selected.lines.map((line) =>
						line.id === lineId ? { ...line, text } : line,
					),
				},
			}),
		});
	};

	const selectLineRange = ({
		lineId,
		shiftKey,
	}: {
		lineId: string;
		shiftKey: boolean;
	}) => {
		if (!selected) return;
		if (!shiftKey || !selectionAnchorId) {
			setSelectionAnchorId(lineId);
			setSelectedLines([lineId]);
			return;
		}
		const anchorIndex = selected.lines.findIndex(
			(line) => line.id === selectionAnchorId,
		);
		const targetIndex = selected.lines.findIndex((line) => line.id === lineId);
		if (anchorIndex === -1 || targetIndex === -1) return;
		const [start, end] = [anchorIndex, targetIndex].sort((a, b) => a - b);
		setSelectedLines(
			selected.lines.slice(start, end + 1).map((line) => line.id),
		);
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
		if (!selected) return;
		const index = selected.lines.findIndex((line) => line.id === lineId);
		if (index === -1) return;
		const currentLine = selected.lines[index];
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
		await persist({
			next: revise({
				song: selected,
				update: {
					lines: [
						...selected.lines.slice(0, index),
						{
							...currentLine,
							text: leftText,
							wordIds: currentLine.wordIds.slice(0, splitWordIndex),
						},
						newLine,
						...selected.lines.slice(index + 1),
					],
					sections: selected.sections.map((section) => ({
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
		if (!selected || selected.lines.length <= 1) return;
		const index = selected.lines.findIndex((line) => line.id === lineId);
		if (index === -1) return;
		const previousLine = selected.lines[index - 1];
		const nextLine = selected.lines[index + 1];
		const lines = selected.lines.filter((line) => line.id !== lineId);
		const sections = selected.sections.flatMap((section) => {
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
		await persist({
			next: revise({ song: selected, update: { lines, sections } }),
		});
		const focusLineId = nextLine?.id ?? previousLine?.id ?? null;
		setPendingLineFocusId(focusLineId);
		setSelectedLines(focusLineId ? [focusLineId] : []);
		setSelectionAnchorId(focusLineId);
	};

	const addSection = async () => {
		if (!selected || selectedLines.length === 0) return;
		const indexes = selectedLines
			.map((id) => selected.lines.findIndex((line) => line.id === id))
			.filter((index) => index >= 0)
			.sort((a, b) => a - b);
		if (
			indexes.length === 0 ||
			indexes[indexes.length - 1] - indexes[0] + 1 !== indexes.length
		)
			return toast.error("Select consecutive lyric lines for a section.");
		const overlaps = selected.sections.filter((existing) => {
			const existingStart = selected.lines.findIndex(
				(line) => line.id === existing.startLineId,
			);
			const existingEnd = selected.lines.findIndex(
				(line) => line.id === existing.endLineId,
			);
			return (
				indexes[0] <= existingEnd &&
				indexes[indexes.length - 1] >= existingStart
			);
		});
		if (overlaps.some((section) => section.kind !== sectionKind))
			return toast.error(
				"This range overlaps a different section. Choose that section type to replace it.",
			);
		const remainingSections = selected.sections.filter(
			(section) => !overlaps.some((overlap) => overlap.id === section.id),
		);
		const section = {
			id: generateUUID(),
			kind: sectionKind,
			name: makeSectionName({
				kind: sectionKind,
				sections: remainingSections,
				customName,
			}),
			startLineId: selected.lines[indexes[0]].id,
			endLineId: selected.lines[indexes[indexes.length - 1]].id,
			color: sectionColor({ kind: sectionKind }),
		};
		const sections = normalizeSections({
			song: selected,
			sections: [...remainingSections, section],
		});
		await persist({
			next: revise({
				song: selected,
				update: {
					sections,
				},
			}),
		});
		setSelectedLines([]);
		setSelectionAnchorId(null);
		setCustomName("");
	};

	const addToTimeline = async () => {
		if (!selected || !activeProject) return;
		setBusy(true);
		try {
			let media = mediaAssets.find(
				(asset) =>
					asset.type === "audio" &&
					asset.file.name === selected.file.name &&
					asset.file.size === selected.file.size,
			);
			if (!media) {
				const [processed] = await processMediaAssets({
					files: [selected.file],
				});
				if (!processed) throw new Error("Could not prepare song audio.");
				media =
					(await editor.media.addMediaAsset({
						projectId: activeProject.metadata.id,
						asset: processed,
					})) ?? undefined;
			}
			if (!media) throw new Error("Could not save song audio to this project.");
			const readySong = revise({
				song: selected,
				update: {
					status: "ready",
					sections: normalizeSections({
						song: selected,
						sections: selected.sections,
					}),
				},
			});
			await persist({ next: readySong, recordHistory: false });
			insertLyricSongIntoTimeline({
				editor,
				song: readySong,
				mediaAsset: media,
				replaceExistingLyricTimeline: true,
			});
			toast.success(
				"Lyric timeline replaced with this song: one linked audio and lyric source.",
			);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not add lyric song to the timeline.",
			);
		} finally {
			setBusy(false);
		}
	};

	const realignSelectedSong = async () => {
		if (!selected) return;
		setBusy(true);
		try {
			const alignment = await realignLyricSong({ song: selected });
			await persist({
				next: revise({
					song: selected,
					update: { ...alignment, status: "ready" },
				}),
			});
			toast.success(
				"Timings re-aligned. Replace the lyric timeline when you are ready to apply them.",
			);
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

	return (
		<PanelView
			title="Lyric songs"
			actions={
				<Button
					size="sm"
					onClick={() => inputRef.current?.click()}
					disabled={busy}
				>
					Import song
				</Button>
			}
			contentClassName="h-full overflow-y-auto"
		>
			<input
				ref={inputRef}
				className="hidden"
				type="file"
				accept="audio/*"
				onChange={(event) => {
					const file = event.currentTarget.files?.[0];
					event.currentTarget.value = "";
					if (file) void importSong(file);
				}}
			/>
			<div className="space-y-3 p-3">
				{songs.length === 0 ? (
					<div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
						Import an MP3 with lyric captions. ElevenLabs scans it once; the
						master stays in your local library.
					</div>
				) : (
					<div className="space-y-1">
						{songs.map((song) => (
							<div
								key={song.id}
								className={`flex w-full items-center gap-2 rounded-md border p-2 text-sm transition-colors ${selectedId === song.id ? "border-primary bg-accent" : "hover:bg-muted"}`}
							>
								<button
									type="button"
									className="min-w-0 flex-1 text-left"
									onClick={() => {
										setSelectedId(song.id);
										setSelectedLines([]);
									}}
								>
									<div className="truncate font-medium">{song.name}</div>
									<div className="mt-1 text-xs text-muted-foreground">
										{song.lines.length} lines · {song.sections.length} sections
										· ElevenLabs
									</div>
								</button>
								<Button
									size="icon"
									variant="ghost"
									aria-label={`Edit ${song.name} lyrics`}
									onClick={() => {
										setSelectedId(song.id);
										setSelectedLines([]);
										setIsEditorOpen(true);
									}}
								>
									<Pencil className="size-4" />
								</Button>
							</div>
						))}
					</div>
				)}
				{selected && (
					<div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
						<b className="text-foreground">{selected.name}</b> is selected. Use
						its pencil to edit lyrics, sections and timing source before
						inserting it.
					</div>
				)}
			</div>
			{selected && (
				<Dialog
					open={
						isEditorOpen || Boolean(requestedLyricSongEditorId === selected.id)
					}
					onOpenChange={(open) => {
						setIsEditorOpen(open);
						if (!open && requestedLyricSongEditorId) {
							setSelectedId(requestedLyricSongEditorId);
							setSelectedLines([]);
							clearRequestedLyricSongEditor();
						}
					}}
				>
					<DialogContent
						className="h-[min(760px,calc(100vh-3rem))] max-w-5xl grid-rows-[auto_1fr_auto] overflow-hidden"
						onKeyDown={(event) => {
							if (!(event.metaKey || event.ctrlKey)) return;
							const key = event.key.toLowerCase();
							const shouldUndo = key === "z" && !event.shiftKey;
							const shouldRedo =
								(key === "z" && event.shiftKey) ||
								(key === "y" && event.ctrlKey);
							if (!shouldUndo && !shouldRedo) return;
							event.preventDefault();
							if (shouldRedo) void redoLyrics();
							else void undoLyrics();
						}}
					>
						<DialogHeader>
							<DialogTitle>{selected.name} — Lyric editor</DialogTitle>
							<DialogDescription>
								ElevenLabs is the timing source. Correct the artist text, select
								whole karaoke lines and mark the song structure here.
							</DialogDescription>
						</DialogHeader>
						<DialogBody className="min-h-0 overflow-hidden p-0">
							<div className="grid min-h-0 flex-1 grid-cols-[1fr_280px]">
								<div className="min-h-0 overflow-y-auto border-r p-5">
									<div className="mb-5 flex items-center justify-between gap-4 border-b pb-4">
										<div>
											<div className="text-sm font-medium">Karaoke lyrics</div>
											<p className="text-xs text-muted-foreground">
												Edit naturally. Click a line number, then Shift-click
												another to select the full range between them.
											</p>
										</div>
										<div className="text-right">
											<div className="text-xs font-medium">
												{selectionLabel}
											</div>
											<div className="mt-1 text-xs text-muted-foreground">
												{selected.lines.length} total lines
											</div>
										</div>
									</div>
									<div className="flex h-10 items-center justify-end gap-1 border-b px-1">
										<Button
											className="mr-auto"
											disabled={busy}
											size="sm"
											variant="outline"
											onClick={() => void realignSelectedSong()}
										>
											<Sparkles className="size-3.5" />
											Re-align timings
										</Button>
										<Button
											aria-label="Undo lyric change"
											disabled={!canUndo}
											size="icon"
											variant="ghost"
											onClick={() => void undoLyrics()}
										>
											<Undo2 className="size-4" />
										</Button>
										<Button
											aria-label="Redo lyric change"
											disabled={!canRedo}
											size="icon"
											variant="ghost"
											onClick={() => void redoLyrics()}
										>
											<Redo2 className="size-4" />
										</Button>
									</div>
									<div className="space-y-0.5">
										{selected.lines.map((line, index) => {
											const lineSection = getSectionForLine({
												song: selected,
												lineId: line.id,
											});
											const sectionColor = lineSection
												? getSectionDisplayColor({
														song: selected,
														section: lineSection,
													})
												: undefined;
											const sectionName = lineSection
												? getSectionDisplayName({
														song: selected,
														section: lineSection,
													})
												: undefined;
											return (
												<div
													key={line.id}
													className={`group flex min-h-10 items-center border-l-2 px-2 transition-colors ${selectedLines.includes(line.id) ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/60"}`}
													style={
														lineSection && sectionColor
															? {
																	borderLeftColor: sectionColor,
																	backgroundColor: `color-mix(in srgb, ${sectionColor} 9%, transparent)`,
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
													{lineSection?.startLineId === line.id &&
														sectionColor && (
															<span
																className="mr-2 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
																style={{ backgroundColor: sectionColor }}
															>
																{sectionName}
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
													<Button
														aria-label={`Delete lyric line ${index + 1}`}
														className="ml-1 shrink-0 text-muted-foreground hover:text-destructive"
														disabled={selected.lines.length <= 1}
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
										1. Choose a complete range on the left. 2. Choose its type
										here. 3. Save it as a visible song section.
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
													sections: selected.sections,
													customName,
												})}
									</Button>
									{selected.sections.length > 0 && (
										<div className="mt-6 space-y-2">
											<div className="text-xs font-medium text-muted-foreground">
												Saved structure
											</div>
											<div className="space-y-1.5">
												{selected.sections.map((section) => (
													<div
														key={section.id}
														className="flex items-center gap-2 rounded border px-2 py-1.5 text-xs"
													>
														<span
															className="size-2 rounded-full"
															style={{
																backgroundColor: getSectionDisplayColor({
																	song: selected,
																	section,
																}),
															}}
														/>
														<span className="font-medium">
															{getSectionDisplayName({
																song: selected,
																section,
															})}
														</span>
														<span className="text-muted-foreground">
															Lines{" "}
															{String(
																selected.lines.findIndex(
																	(line) => line.id === section.startLineId,
																) + 1,
															).padStart(2, "0")}
															–
															{String(
																selected.lines.findIndex(
																	(line) => line.id === section.endLineId,
																) + 1,
															).padStart(2, "0")}
														</span>
													</div>
												))}
											</div>
										</div>
									)}
								</aside>
							</div>
						</DialogBody>
						<DialogFooter>
							<Button variant="outline" onClick={() => setIsEditorOpen(false)}>
								Close
							</Button>
							<Button onClick={() => void addToTimeline()} disabled={busy}>
								Replace lyric timeline with this song
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
		</PanelView>
	);
}
