"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, ChevronLeft, LoaderCircle, Pause, Play, Plus, ScissorsLineDashed, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/utils/ui";
import { useEditor } from "@/editor/use-editor";
import {
	getApiError,
	parseElevenLabsTranscriptResponse,
	type LyricCue,
	type LyricLine,
	type LyricReviewState,
	type LyricSection,
} from "./contracts";
import { loadLyricReview, saveLyricReview, saveTemplateDraft } from "./storage";
import { loadCachedSong, saveCachedSong } from "./audio-cache";
import {
	AlignmentMismatchError,
	alignWordsToLines,
	flattenLinesForAlignment,
	getSectionLines,
	getTimelineDuration,
	moveSharedBoundary,
	sectionsOverlap,
	splitCueAtPlayhead,
	splitTranscriptIntoLines,
} from "./timeline";

const DEFAULT_ZOOM = 220;
const MAX_HISTORY = 40;
type Screen = "structure" | "range" | "timing";

export function LyricsReviewDesk() {
	const router = useRouter();
	const editor = useEditor();
	const audioRef = useRef<HTMLAudioElement>(null);
	const auditionTimerRef = useRef<number | null>(null);
	const [audioFile, setAudioFile] = useState<File | null>(null);
	const [audioUrl, setAudioUrl] = useState<string | null>(null);
	const [audioDurationMs, setAudioDurationMs] = useState(0);
	const [review, setReview] = useState<LyricReviewState | null>(() => typeof window === "undefined" ? null : loadLyricReview());
	const initialReviewRef = useRef(review);
	const cachedAudioIdentityRef = useRef<string | null>(null);
	const [isRestoringSong, setIsRestoringSong] = useState(true);
	const [screen, setScreen] = useState<Screen>("structure");
	const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
	const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
	const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
	const [sectionLabel, setSectionLabel] = useState("Hook");
	const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
	const [playheadMs, setPlayheadMs] = useState(0);
	const [isPlaying, setIsPlaying] = useState(false);
	const [auditionEndMs, setAuditionEndMs] = useState<number | null>(null);
	const [isWorking, setIsWorking] = useState<"transcribe" | "align" | "template" | null>(null);
	const [zoom, setZoom] = useState(DEFAULT_ZOOM);
	const [undoStack, setUndoStack] = useState<LyricReviewState[]>([]);
	const [redoStack, setRedoStack] = useState<LyricReviewState[]>([]);

	useEffect(() => () => {
		if (audioUrl) URL.revokeObjectURL(audioUrl);
		if (auditionTimerRef.current !== null) window.clearTimeout(auditionTimerRef.current);
	}, [audioUrl]);

	useEffect(() => {
		let cancelled = false;
		void loadCachedSong().then((cachedSong) => {
			const savedReview = initialReviewRef.current;
			if (cancelled || !cachedSong || !savedReview || cachedSong.songName !== savedReview.songName) return;
			cachedAudioIdentityRef.current = getAudioIdentity(cachedSong.file);
			setAudioFile(cachedSong.file);
			setAudioUrl(URL.createObjectURL(cachedSong.file));
			toast.message(`Restored ${savedReview.songName} from this browser.`);
		}).catch(() => {
			// A private-mode or quota-restricted browser can still use the review without audio caching.
		}).finally(() => {
			if (!cancelled) setIsRestoringSong(false);
		});
		return () => { cancelled = true; };
	}, []);

	const reviewSongName = review?.songName;

	useEffect(() => {
		if (!audioFile || !reviewSongName) return;
		const identity = getAudioIdentity(audioFile);
		if (cachedAudioIdentityRef.current === identity) return;
		cachedAudioIdentityRef.current = identity;
		void saveCachedSong({ file: audioFile, songName: reviewSongName }).catch(() => {
			toast.warning("Lyrics are saved, but this browser could not cache the audio file.");
		});
	}, [audioFile, reviewSongName]);

	const updateReview = useCallback((updater: (current: LyricReviewState) => LyricReviewState, { history = true }: { history?: boolean } = {}) => {
		setReview((current) => {
			if (!current) return current;
			const next = { ...updater(current), updatedAt: new Date().toISOString() };
			if (history) {
				setUndoStack((items) => [...items, current].slice(-MAX_HISTORY));
				setRedoStack([]);
			}
			saveLyricReview(next);
			return next;
		});
	}, []);

	const undo = useCallback(() => {
		setUndoStack((items) => {
			const previous = items.at(-1);
			if (!previous) return items;
			setReview((current) => {
				if (current) setRedoStack((redo) => [...redo, current]);
				saveLyricReview(previous);
				return previous;
			});
			return items.slice(0, -1);
		});
	}, []);

	const redo = useCallback(() => {
		setRedoStack((items) => {
			const next = items.at(-1);
			if (!next) return items;
			setReview((current) => {
				if (current) setUndoStack((undoItems) => [...undoItems, current].slice(-MAX_HISTORY));
				saveLyricReview(next);
				return next;
			});
			return items.slice(0, -1);
		});
	}, []);

	const clearAudition = useCallback(() => {
		if (auditionTimerRef.current !== null) window.clearTimeout(auditionTimerRef.current);
		auditionTimerRef.current = null;
		setAuditionEndMs(null);
	}, []);

	const activeSection = review?.sections.find((section) => section.id === activeSectionId) ?? null;
	const activeTiming = activeSection ? review?.timings[activeSection.id] : undefined;
	const activeCues = useMemo(() => activeTiming?.cues ?? [], [activeTiming]);
	const selectedCue = activeCues.find((cue) => cue.id === selectedCueId) ?? null;
	const activeCueId = activeCues.find((cue) => playheadMs >= cue.startMs && playheadMs < cue.endMs)?.id ?? null;

	const seekTo = useCallback(({ timeMs }: { timeMs: number }) => {
		clearAudition();
		setPlayheadMs(timeMs);
		if (audioRef.current) audioRef.current.currentTime = timeMs / 1000;
	}, [clearAudition]);

	const auditionCue = useCallback((cue: LyricCue) => {
		const audio = audioRef.current;
		clearAudition();
		setSelectedCueId(cue.id);
		setPlayheadMs(cue.startMs);
		setAuditionEndMs(cue.endMs);
		if (!audio) return;
		audio.currentTime = cue.startMs / 1000;
		void audio.play().then(() => {
			auditionTimerRef.current = window.setTimeout(() => {
				audio.currentTime = cue.endMs / 1000;
				audio.pause();
				setPlayheadMs(cue.endMs);
				clearAudition();
			}, Math.max(0, cue.endMs - cue.startMs));
		}).catch(clearAudition);
	}, [clearAudition]);

	const togglePlayback = useCallback(() => {
		const audio = audioRef.current;
		const sectionRange = getSectionRange({ section: activeSection, cues: activeCues });
		if (!audio || !sectionRange) return;
		clearAudition();
		if (audio.paused) {
			if (audio.currentTime * 1000 < sectionRange.startMs || audio.currentTime * 1000 >= sectionRange.endMs) {
				audio.currentTime = sectionRange.startMs / 1000;
				setPlayheadMs(sectionRange.startMs);
			}
			void audio.play().catch(() => undefined);
		}
		else audio.pause();
	}, [activeCues, activeSection, clearAudition]);

	const handleAudioFile = async (file: File) => {
		if (audioUrl) URL.revokeObjectURL(audioUrl);
		setAudioFile(file);
		setAudioUrl(URL.createObjectURL(file));
		setAudioDurationMs(0);
		const songName = getSongName(file);
		if (review?.songName === songName) {
			cachedAudioIdentityRef.current = getAudioIdentity(file);
			void saveCachedSong({ file, songName }).catch(() => undefined);
			toast.success("Restored your saved lyric draft without re-transcribing.");
			return;
		}
		setReview(null);
		setScreen("structure");
		setActiveSectionId(null);
		setSelectedCueId(null);
		setSelectedLineIds([]);
		setPlayheadMs(0);
		setUndoStack([]);
		setRedoStack([]);
		setIsWorking("transcribe");
		try {
			const form = new FormData();
			form.set("file", file);
			const response = await fetch("/api/lyrics/transcribe", { method: "POST", body: form });
			const body: unknown = await response.json();
			if (!response.ok) throw new Error(getApiError({ value: body, fallback: "Transcription failed." }));
			const payload = parseElevenLabsTranscriptResponse(body);
			if (!payload?.text.trim()) throw new Error("ElevenLabs returned no lyrics.");
			const next: LyricReviewState = { version: 2, songName, lines: splitTranscriptIntoLines({ transcript: payload.text }), sections: [], timings: {}, updatedAt: new Date().toISOString() };
			saveLyricReview(next);
			setReview(next);
			toast.success("Lyrics draft is ready. Shape the real lines first.");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Transcription failed.");
		} finally {
			setIsWorking(null);
		}
	};

	const selectLine = ({ lineId, event }: { lineId: string; event: MouseEvent<HTMLButtonElement> }) => {
		if (!review) return;
		if (event.shiftKey && selectionAnchorId) {
			const start = review.lines.findIndex((line) => line.id === selectionAnchorId);
			const end = review.lines.findIndex((line) => line.id === lineId);
			if (start !== -1 && end !== -1) setSelectedLineIds(review.lines.slice(Math.min(start, end), Math.max(start, end) + 1).map((line) => line.id));
			return;
		}
		setSelectionAnchorId(lineId);
		setSelectedLineIds((ids) => ids.includes(lineId) ? ids.filter((id) => id !== lineId) : [lineId]);
	};

	const updateLine = ({ lineId, text }: { lineId: string; text: string }) => {
		updateReview((current) => {
			const affectedSectionIds = current.sections.filter((section) => getSectionLines({ lines: current.lines, section }).some((line) => line.id === lineId)).map((section) => section.id);
			return {
				...current,
				lines: current.lines.map((line) => line.id === lineId ? { ...line, text } : line),
				timings: Object.fromEntries(Object.entries(current.timings).map(([id, timing]) => [id, affectedSectionIds.includes(id) ? { ...timing, status: "needs-alignment" as const } : timing])),
			};
		});
	};

	const insertLineAfter = ({ lineId, rightText = "" }: { lineId: string | null; rightText?: string }) => {
		const nextLineId = `line-${crypto.randomUUID()}`;
		updateReview((current) => {
			const index = lineId ? current.lines.findIndex((line) => line.id === lineId) : current.lines.length - 1;
			const lines = [...current.lines];
			lines.splice(Math.max(0, index + 1), 0, { id: nextLineId, text: rightText });
			const sections = current.sections.map((section) => section.endLineId === lineId ? { ...section, endLineId: nextLineId } : section);
			const affectedSectionIds = sections.filter((section) => getSectionLines({ lines, section }).some((line) => line.id === nextLineId || line.id === lineId)).map((section) => section.id);
			return { ...current, lines, sections, timings: Object.fromEntries(Object.entries(current.timings).map(([id, timing]) => [id, affectedSectionIds.includes(id) ? { ...timing, status: "needs-alignment" as const } : timing])) };
		});
	};

	const addLine = () => insertLineAfter({ lineId: selectionAnchorId });

	const createSection = () => {
		if (!review || !selectedLineIds.length) return;
		const selected = review.lines.filter((line) => selectedLineIds.includes(line.id));
		if (selected.some((line) => !line.text.trim())) {
			toast.error("Fill or remove empty lines before making a section.");
			return;
		}
		const section: LyricSection = { id: `section-${crypto.randomUUID()}`, label: sectionLabel.trim() || "Section", startLineId: selected[0]?.id ?? "", endLineId: selected.at(-1)?.id ?? "" };
		if (sectionsOverlap({ lines: review.lines, sections: review.sections, nextSection: section })) {
			toast.error("Sections cannot overlap. Select a clean range of lines.");
			return;
		}
		updateReview((current) => ({ ...current, sections: [...current.sections, section] }));
		setSelectedLineIds([]);
		setSelectionAnchorId(null);
		toast.success(`${section.label} is ready to time.`);
	};

	const removeSection = (sectionId: string) => updateReview((current) => {
		const { [sectionId]: _removed, ...timings } = current.timings;
		return { ...current, sections: current.sections.filter((section) => section.id !== sectionId), timings };
	});

	const openSectionTiming = async (section: LyricSection) => {
		if (!audioFile || !review) return;
		const timing = review.timings[section.id];
		if (timing?.status === "ready") {
			setActiveSectionId(section.id);
			setSelectedCueId(timing.cues[0]?.id ?? null);
			setPlayheadMs(timing.cues[0]?.startMs ?? 0);
			setScreen("timing");
			return;
		}
		if (!hasAudioRange(section)) {
			setActiveSectionId(section.id);
			setScreen("range");
			return;
		}
		await alignSection(section);
	};

	const alignSection = async (section: LyricSection) => {
		if (!audioFile || !review || !hasAudioRange(section)) return;
		const lines = getSectionLines({ lines: review.lines, section });
		if (!lines.length) return;
		if (lines.some((line) => !line.text.trim())) {
			toast.error("Fill or remove empty lines inside this section before timing.");
			return;
		}
		setIsWorking("align");
		try {
			const source = await createAlignedAudioClip({ file: audioFile, startMs: section.audioStartMs, endMs: section.audioEndMs });
			const form = new FormData();
			form.set("file", source);
			form.set("text", flattenLinesForAlignment({ lines }));
			const response = await fetch("/api/lyrics/align", { method: "POST", body: form });
			const body: unknown = await response.json();
			if (!response.ok) throw new Error(getApiError({ value: body, fallback: "Alignment failed." }));
			const payload = parseElevenLabsTranscriptResponse(body);
			if (!payload) throw new Error("ElevenLabs returned an invalid alignment response.");
			const cues = alignWordsToLines({ lines, sectionId: section.id, words: payload.words }).map((cue) => ({ ...cue, startMs: cue.startMs + section.audioStartMs, endMs: cue.endMs + section.audioStartMs }));
			updateReview((current) => ({ ...current, timings: { ...current.timings, [section.id]: { sectionId: section.id, cues, status: "ready", updatedAt: new Date().toISOString() } } }));
			setActiveSectionId(section.id);
			setSelectedCueId(cues[0]?.id ?? null);
			setPlayheadMs(cues[0]?.startMs ?? 0);
			setScreen("timing");
			toast.success(`${section.label} is timed and ready to review.`);
		} catch (error) {
			if (error instanceof AlignmentMismatchError) toast.error("Alignment needs one small text correction.", { description: error.message });
			else toast.error(error instanceof Error ? error.message : "Alignment failed.");
		} finally {
			setIsWorking(null);
		}
	};

	const saveSectionRange = async ({ startMs, endMs }: { startMs: number; endMs: number }) => {
		if (!activeSection) return;
		const section = { ...activeSection, audioStartMs: startMs, audioEndMs: endMs };
		updateReview((current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id ? section : item) }));
		await alignSection(section);
	};

	const updateCueText = ({ cueId, text }: { cueId: string; text: string }) => {
		if (!activeSection) return;
		updateReview((current) => {
			const timing = current.timings[activeSection.id];
			if (!timing) return current;
			const cues = timing.cues.map((cue) => cue.id === cueId ? { ...cue, text } : cue);
			const sectionLineIds = new Set(getSectionLines({ lines: current.lines, section: activeSection }).map((line) => line.id));
			const lines = current.lines.map((line) => sectionLineIds.has(line.id) ? { ...line, text: cues.filter((cue) => cue.lineId === line.id).map((cue) => cue.text).join(" ") } : line);
			return { ...current, lines, timings: { ...current.timings, [activeSection.id]: { ...timing, cues, status: "needs-alignment" } } };
		});
	};

	const trimBoundary = ({ leftCueIndex, ms }: { leftCueIndex: number; ms: number }) => {
		if (!activeSection) return;
		updateReview((current) => {
			const timing = current.timings[activeSection.id];
			return timing ? { ...current, timings: { ...current.timings, [activeSection.id]: { ...timing, cues: moveSharedBoundary({ cues: timing.cues, leftCueIndex, requestedMs: ms }) } } } : current;
		});
	};

	const splitSelectedCue = useCallback(() => {
		if (!activeSection || !selectedCueId) return;
		const split = splitCueAtPlayhead({ cues: activeCues, cueId: selectedCueId, playheadMs });
		if (!split) {
			toast.message("Place the playhead inside the selected word before splitting it.");
			return;
		}
		updateReview((current) => {
			const timing = current.timings[activeSection.id];
			return timing ? { ...current, timings: { ...current.timings, [activeSection.id]: { ...timing, cues: split.cues } } } : current;
		});
		setSelectedCueId(split.rightCueId);
	}, [activeCues, activeSection, playheadMs, selectedCueId, updateReview]);

	const deleteSelectedCue = useCallback(() => {
		if (!activeSection || !selectedCueId) return;
		const deletedIndex = activeCues.findIndex((cue) => cue.id === selectedCueId);
		if (deletedIndex === -1) return;
		const nextSelection = activeCues[deletedIndex + 1]?.id ?? activeCues[deletedIndex - 1]?.id ?? null;
		updateReview((current) => {
			const timing = current.timings[activeSection.id];
			if (!timing) return current;
			const cues = timing.cues.filter((cue) => cue.id !== selectedCueId);
			const lineIds = new Set(getSectionLines({ lines: current.lines, section: activeSection }).map((line) => line.id));
			const lines = current.lines.map((line) => lineIds.has(line.id) ? { ...line, text: cues.filter((cue) => cue.lineId === line.id).map((cue) => cue.text).join(" ") } : line);
			return { ...current, lines, timings: { ...current.timings, [activeSection.id]: { ...timing, cues, status: "needs-alignment" } } };
		});
		setSelectedCueId(nextSelection);
		toast.message("Word removed. Re-align this section when the lyric is final.");
	}, [activeCues, activeSection, selectedCueId, updateReview]);

	const createTemplate = async () => {
		if (!review || !activeSection || !activeTiming || activeTiming.status !== "ready") return;
		const audioRange = getSectionRange({ section: activeSection, cues: activeTiming.cues });
		if (!audioRange) return;
		setIsWorking("template");
		try {
			const projectId = await editor.project.createNewProject({ name: `${review.songName} — ${activeSection.label}` });
			const lines = getSectionLines({ lines: review.lines, section: activeSection });
			saveTemplateDraft({ projectId, songName: review.songName, section: activeSection, lines, cues: activeTiming.cues, audioStartMs: audioRange.startMs, audioEndMs: audioRange.endMs, createdAt: new Date().toISOString() });
			router.push(`/editor/${projectId}`);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Could not create template project.");
		} finally {
			setIsWorking(null);
		}
	};

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
			if (event.code === "Space") { event.preventDefault(); togglePlayback(); }
			if (event.key.toLowerCase() === "b") splitSelectedCue();
			if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); deleteSelectedCue(); }
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
				event.preventDefault();
				if (event.shiftKey) redo();
				else undo();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [deleteSelectedCue, redo, splitSelectedCue, togglePlayback, undo]);

	return (
		<div className="min-h-screen bg-background text-foreground">
			<header className="flex h-14 items-center justify-between border-b px-5">
				<div className="flex items-center gap-3"><div className="grid size-7 place-items-center rounded bg-foreground text-background"><AudioLines className="size-4" /></div><span className="font-medium tracking-tight">lyricslop</span><span className="text-muted-foreground text-sm">Artist lyrics</span></div>
				<div className="flex items-center gap-2"><Button variant="ghost" size="sm" onClick={undo} disabled={!undoStack.length}>Undo</Button><Button variant="ghost" size="sm" onClick={redo} disabled={!redoStack.length}>Redo</Button><span className="text-muted-foreground text-xs">ElevenLabs · local draft</span></div>
			</header>
			{!audioFile ? <UploadPanel isWorking={isWorking === "transcribe" || isRestoringSong} isRestoring={isRestoringSong} onFile={handleAudioFile} /> : null}
			{audioFile && review && screen === "structure" ? <LyricsStructureScreen review={review} selectedLineIds={selectedLineIds} sectionLabel={sectionLabel} isWorking={isWorking} onSectionLabel={setSectionLabel} onSelectLine={selectLine} onUpdateLine={updateLine} onAddLine={addLine} onCreateSection={createSection} onRemoveSection={removeSection} onOpenTiming={openSectionTiming} /> : null}
			{audioFile && review && screen === "range" && activeSection ? <SectionRangeScreen section={activeSection} suggestedRange={getSectionRange({ section: activeSection, cues: activeTiming?.cues ?? [] })} audioFile={audioFile} audioDurationMs={audioDurationMs} isWorking={isWorking} onBack={() => setScreen(activeTiming ? "timing" : "structure")} onConfirm={saveSectionRange} /> : null}
			{audioFile && review && screen === "timing" && activeSection && activeTiming ? <SectionTimingScreen section={activeSection} lines={getSectionLines({ lines: review.lines, section: activeSection })} cues={activeTiming.cues} status={activeTiming.status} selectedCue={selectedCue} selectedCueId={selectedCueId} activeCueId={activeCueId} playheadMs={playheadMs} isPlaying={isPlaying} zoom={zoom} audioFile={audioFile} isWorking={isWorking} onBack={() => { clearAudition(); audioRef.current?.pause(); setScreen("structure"); }} onChangeRange={() => { clearAudition(); audioRef.current?.pause(); setScreen("range"); }} onSelect={auditionCue} onTogglePlayback={togglePlayback} onSeek={seekTo} onTrim={trimBoundary} onSplit={splitSelectedCue} onDelete={deleteSelectedCue} onUpdateCueText={updateCueText} onZoom={setZoom} onReAlign={() => openSectionTiming(activeSection)} onCreateTemplate={createTemplate} /> : null}
			<audio ref={audioRef} src={audioUrl ?? undefined} onLoadedMetadata={(event) => setAudioDurationMs(Math.round(event.currentTarget.duration * 1000))} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onTimeUpdate={(event) => { const timeMs = Math.round(event.currentTarget.currentTime * 1000); const sectionRange = screen === "timing" ? getSectionRange({ section: activeSection, cues: activeCues }) : null; const stopAtMs = auditionEndMs ?? sectionRange?.endMs ?? null; if (stopAtMs !== null && timeMs >= stopAtMs) { event.currentTarget.currentTime = stopAtMs / 1000; event.currentTarget.pause(); setPlayheadMs(stopAtMs); clearAudition(); return; } setPlayheadMs(timeMs); }}><track kind="captions" /></audio>
		</div>
	);
}

function UploadPanel({ isWorking, isRestoring, onFile }: { isWorking: boolean; isRestoring: boolean; onFile: (file: File) => void }) {
	return <label className={cn("mx-auto mt-20 flex w-full max-w-xl flex-col items-center rounded-2xl border border-dashed bg-card px-8 py-16 text-center transition-colors", isWorking ? "cursor-wait" : "cursor-pointer hover:bg-accent")}><div className="grid size-11 place-items-center rounded-full border bg-background"><Upload className="size-5" /></div><h1 className="mt-5 text-xl font-semibold">Start with a song</h1><p className="text-muted-foreground mt-2 max-w-sm text-sm leading-6">ElevenLabs makes the first lyric draft. You decide the real lines and sections before anything gets timed.</p><span className="mt-6 inline-flex h-9 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-medium text-background">{isWorking ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}{isRestoring ? "Restoring local song…" : isWorking ? "Transcribing…" : "Choose audio"}</span><input className="sr-only" type="file" accept="audio/*" disabled={isWorking} onChange={(event) => { const file = event.target.files?.[0]; if (file) onFile(file); }} /></label>;
}

function getSongName(file: File): string {
	return file.name.replace(/\.[^.]+$/, "");
}

function getAudioIdentity(file: File): string {
	return `${file.name}:${file.size}:${file.lastModified}`;
}

function LyricsStructureScreen({ review, selectedLineIds, sectionLabel, isWorking, onSectionLabel, onSelectLine, onUpdateLine, onAddLine, onCreateSection, onRemoveSection, onOpenTiming }: { review: LyricReviewState; selectedLineIds: string[]; sectionLabel: string; isWorking: string | null; onSectionLabel: (label: string) => void; onSelectLine: (options: { lineId: string; event: MouseEvent<HTMLButtonElement> }) => void; onUpdateLine: (options: { lineId: string; text: string }) => void; onAddLine: () => void; onCreateSection: () => void; onRemoveSection: (sectionId: string) => void; onOpenTiming: (section: LyricSection) => void }) {
	return (
		<main className="mx-auto w-full max-w-5xl px-5 py-9">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div><p className="text-muted-foreground text-xs font-medium uppercase tracking-[0.14em]">Step 1 of 2 · Lyrics structure</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">{review.songName}</h1><p className="text-muted-foreground mt-2 text-sm">Correct ElevenLabs, use one paragraph per karaoke line, then mark the sections worth turning into templates.</p></div>
				<div className="text-muted-foreground text-sm tabular-nums">{review.lines.length} lines · {review.sections.length} sections</div>
			</div>
			<div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
				<section>
					<div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-medium">Lyrics</h2><p className="text-muted-foreground mt-1 text-xs">Click a line number; Shift-click selects a whole range for a section. Add line inserts after your last selected line.</p></div><Button size="sm" variant="outline" onClick={onAddLine}><Plus /> Add line</Button></div>
					<div className="overflow-hidden rounded-xl border bg-card">
						{review.lines.map((line, index) => <div key={line.id} className={cn("flex gap-3 border-b p-3 last:border-b-0", selectedLineIds.includes(line.id) && "bg-primary/10")}><button type="button" onClick={(event) => onSelectLine({ lineId: line.id, event })} className={cn("mt-1 grid size-7 shrink-0 place-items-center rounded text-xs tabular-nums", selectedLineIds.includes(line.id) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent")} aria-label={`Select line ${index + 1}`}>{String(index + 1).padStart(2, "0")}</button><div className="min-w-0 flex-1"><Input value={line.text} onChange={(event) => onUpdateLine({ lineId: line.id, text: event.target.value })} placeholder="Write lyric line" className="h-10 bg-background" aria-label={`Lyrics line ${index + 1}`} /></div></div>)}
					</div>
				</section>
				<aside className="space-y-5"><section className="rounded-xl border bg-card p-4"><h2 className="text-sm font-medium">Make a section</h2><p className="text-muted-foreground mt-1 text-xs leading-5">Select complete lines, name the part, then refine its timing separately.</p><Input className="mt-4" value={sectionLabel} onChange={(event) => onSectionLabel(event.target.value)} placeholder="Hook, Verse, Bridge…" list="section-labels" /><datalist id="section-labels"><option value="Hook" /><option value="Verse" /><option value="Bridge" /><option value="Intro" /><option value="Outro" /></datalist><Button className="mt-3 w-full" onClick={onCreateSection} disabled={!selectedLineIds.length}>Create section</Button></section><section className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-medium">Template sections</h2><span className="text-muted-foreground text-xs">{review.sections.length}</span></div><div className="mt-3 space-y-2">{review.sections.length ? review.sections.map((section) => { const timing = review.timings[section.id]; const lines = getSectionLines({ lines: review.lines, section }); return <div key={section.id} className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><div><p className="text-sm font-medium">{section.label}</p><p className="text-muted-foreground text-xs">{lines.length} lines · {timing?.status === "ready" ? "timed" : "needs timing"}</p></div><Button size="icon" variant="ghost" onClick={() => onRemoveSection(section.id)} aria-label={`Remove ${section.label}`}><X /></Button></div><Button className="mt-3 w-full" size="sm" variant={timing?.status === "ready" ? "outline" : "default"} onClick={() => onOpenTiming(section)} disabled={Boolean(isWorking)}>{isWorking === "align" ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{timing?.status === "ready" ? "Review timing" : "Timing prüfen"}</Button></div>; }) : <p className="text-muted-foreground text-sm">No sections yet.</p>}</div></section></aside>
			</div>
		</main>
	);
}

function SectionRangeScreen({ section, suggestedRange, audioFile, audioDurationMs, isWorking, onBack, onConfirm }: { section: LyricSection; suggestedRange: { startMs: number; endMs: number } | null; audioFile: File; audioDurationMs: number; isWorking: string | null; onBack: () => void; onConfirm: (range: { startMs: number; endMs: number }) => Promise<void> }) {
	const defaultEndMs = Math.min(audioDurationMs, 20_000);
	const [startMs, setStartMs] = useState(suggestedRange?.startMs ?? 0);
	const [endMs, setEndMs] = useState(suggestedRange?.endMs ?? defaultEndMs);
	const safeEndMs = Math.max(startMs + 500, endMs);
	const width = Math.max(860, (audioDurationMs / 1000) * 110 + 64);
	const selectionLeft = audioDurationMs ? (startMs / audioDurationMs) * 100 : 0;
	const selectionWidth = audioDurationMs ? ((safeEndMs - startMs) / audioDurationMs) * 100 : 0;
	return <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-6xl flex-col px-5 py-6"><div className="flex items-center gap-3"><Button size="icon" variant="ghost" onClick={onBack} aria-label="Back to lyrics structure"><ChevronLeft /></Button><div><p className="text-muted-foreground text-xs font-medium uppercase tracking-[0.14em]">Section range</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Find {section.label} in the song</h1><p className="text-muted-foreground mt-1 text-sm">Mark only the audio in which these lyrics occur. ElevenLabs receives this clip, not the full song.</p></div></div>{audioDurationMs ? <section className="mt-8 rounded-xl border bg-card p-5"><div className="overflow-x-auto pb-3"><div className="relative h-48 select-none" style={{ width }}><div className="absolute inset-x-0 top-0 flex justify-between text-xs tabular-nums text-muted-foreground"><span>0:00</span><span>{formatMs(audioDurationMs)}</span></div><div className="absolute inset-x-0 top-8 h-28 overflow-hidden rounded-md border bg-muted/20"><AudioWaveformLane audioFile={audioFile} startMs={0} endMs={audioDurationMs} bucketCount={Math.max(120, Math.ceil(audioDurationMs / 80))} /><div className="pointer-events-none absolute inset-y-0 border-x-2 border-primary bg-primary/20" style={{ left: `${selectionLeft}%`, width: `${selectionWidth}%` }} /></div><div className="absolute inset-x-0 bottom-0 grid gap-2"><label className="grid gap-1 text-xs text-muted-foreground">Start · {formatMs(startMs)}<input aria-label="Section audio start" type="range" min={0} max={Math.max(0, safeEndMs - 500)} value={startMs} onChange={(event) => setStartMs(Number(event.target.value))} /></label><label className="grid gap-1 text-xs text-muted-foreground">End · {formatMs(safeEndMs)}<input aria-label="Section audio end" type="range" min={Math.min(audioDurationMs, startMs + 500)} max={audioDurationMs} value={safeEndMs} onChange={(event) => setEndMs(Number(event.target.value))} /></label></div></div></div><div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="text-muted-foreground text-sm tabular-nums">Selected: {formatMs(startMs)} – {formatMs(safeEndMs)} · {formatMs(safeEndMs - startMs)}</p><Button onClick={() => void onConfirm({ startMs, endMs: safeEndMs })} disabled={Boolean(isWorking)}>{isWorking === "align" ? <LoaderCircle className="animate-spin" /> : <Sparkles />}Align this section</Button></div></section> : <div className="grid flex-1 place-items-center"><div className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Reading audio length…</div></div>}</main>;
}

function SectionTimingScreen({ section, lines, cues, status, selectedCue, selectedCueId, activeCueId, playheadMs, isPlaying, zoom, audioFile, isWorking, onBack, onChangeRange, onSelect, onTogglePlayback, onSeek, onTrim, onSplit, onDelete, onUpdateCueText, onZoom, onReAlign, onCreateTemplate }: { section: LyricSection; lines: LyricLine[]; cues: LyricCue[]; status: "ready" | "needs-alignment"; selectedCue: LyricCue | null; selectedCueId: string | null; activeCueId: string | null; playheadMs: number; isPlaying: boolean; zoom: number; audioFile: File; isWorking: string | null; onBack: () => void; onChangeRange: () => void; onSelect: (cue: LyricCue) => void; onTogglePlayback: () => void; onSeek: (options: { timeMs: number }) => void; onTrim: (options: { leftCueIndex: number; ms: number }) => void; onSplit: () => void; onDelete: () => void; onUpdateCueText: (options: { cueId: string; text: string }) => void; onZoom: (value: number) => void; onReAlign: () => void; onCreateTemplate: () => void }) {
	const audioRange = getSectionRange({ section, cues });
	return <main className="flex min-h-[calc(100vh-3.5rem)] flex-col"><div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-6"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><Button size="icon" variant="ghost" onClick={onBack} aria-label="Back to lyrics structure"><ChevronLeft /></Button><div><p className="text-muted-foreground text-xs font-medium uppercase tracking-[0.14em]">Step 2 of 2 · Section timing</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">{section.label}</h1></div></div><div className="flex items-center gap-2"><Button variant="outline" onClick={onChangeRange} disabled={Boolean(isWorking)}>Change song range</Button>{status === "needs-alignment" ? <Button variant="outline" onClick={onReAlign} disabled={Boolean(isWorking)}><Sparkles /> Re-align section</Button> : null}<Button onClick={onCreateTemplate} disabled={status !== "ready" || Boolean(isWorking)}>{isWorking === "template" ? <LoaderCircle className="animate-spin" /> : <Sparkles />}Create template</Button></div></div>
			<section className="mt-6 flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border bg-card"><div className="flex items-center justify-between border-b px-4 py-3"><div><p className="text-sm font-medium">Karaoke preview</p><p className="text-muted-foreground mt-0.5 text-xs">Click a word to hear exactly what ElevenLabs placed there.</p></div><Button size="icon" variant="outline" onClick={onTogglePlayback} aria-label="Play or pause section">{isPlaying ? <Pause /> : <Play />}</Button></div><KaraokePreview lines={lines} cues={cues} activeCueId={activeCueId} selectedCueId={selectedCueId} playheadMs={playheadMs} onSelect={onSelect} /></section>
			<div className="flex min-h-16 items-center justify-center py-3">{selectedCue ? <div className="flex flex-wrap items-center justify-center gap-2 rounded-full border bg-card px-3 py-2 shadow-sm"><span className="text-muted-foreground text-xs tabular-nums">{formatMs(selectedCue.startMs)}–{formatMs(selectedCue.endMs)}</span><Input className="h-8 w-36" value={selectedCue.text} onChange={(event) => onUpdateCueText({ cueId: selectedCue.id, text: event.target.value })} aria-label="Selected word text" /><Button size="sm" variant="outline" onClick={() => onSelect(selectedCue)}><Play /> Hear word</Button><Button size="sm" variant="outline" onClick={onSplit}><ScissorsLineDashed /> Split <kbd className="text-muted-foreground">B</kbd></Button><Button size="sm" variant="ghost" onClick={onDelete} aria-label="Delete selected word"><Trash2 /> Delete</Button></div> : <p className="text-muted-foreground text-sm">Select a word in the preview or timeline.</p>}</div>
		</div><section className="w-full border-t bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3"><div><p className="text-sm font-medium">Word timing</p><p className="text-muted-foreground text-xs">Drag a blue divider for timing. Scroll sideways; zoom into fast bars.</p></div><div className="flex items-center gap-2"><span className="text-muted-foreground text-xs">Zoom</span><input aria-label="Timeline zoom" type="range" min="80" max="420" value={zoom} onChange={(event) => onZoom(Number(event.target.value))} /><span className="w-10 text-right text-xs tabular-nums">{zoom}px</span></div></div><WordTimeline audioFile={audioFile} cues={cues} audioRange={audioRange} zoom={zoom} playheadMs={playheadMs} activeCueId={activeCueId} selectedCueId={selectedCueId} onSelect={onSelect} onSeek={onSeek} onTrim={onTrim} /></section></main>;
}

function KaraokePreview({ lines, cues, activeCueId, selectedCueId, playheadMs, onSelect }: { lines: LyricLine[]; cues: LyricCue[]; activeCueId: string | null; selectedCueId: string | null; playheadMs: number; onSelect: (cue: LyricCue) => void }) {
	const activeLineId = cues.find((cue) => cue.id === activeCueId)?.lineId ?? cues.find((cue) => cue.id === selectedCueId)?.lineId ?? lines[0]?.id;
	const line = lines.find((candidate) => candidate.id === activeLineId) ?? lines[0];
	const lineCues = cues.filter((cue) => cue.lineId === line?.id);
	return <div className="grid flex-1 place-items-center bg-muted/10 px-8 py-12"><div className="flex max-w-4xl flex-wrap justify-center gap-x-3 gap-y-2 text-center text-3xl font-semibold leading-relaxed tracking-tight sm:text-5xl">{lineCues.map((cue) => <button key={cue.id} type="button" onClick={() => onSelect(cue)} className={cn("relative rounded-md px-1.5 py-0.5 transition-colors", selectedCueId === cue.id && "ring-1 ring-foreground/30", activeCueId === cue.id ? "text-primary" : "text-foreground hover:bg-accent")}><span aria-hidden className="absolute inset-x-1 bottom-0 h-0.5 origin-left bg-primary/70" style={{ transform: `scaleX(${getCueProgress({ cue, playheadMs })})` }} /><span className="relative">{cue.text}</span></button>)}</div></div>;
}

function WordTimeline({ audioFile, cues, audioRange, zoom, playheadMs, activeCueId, selectedCueId, onSelect, onSeek, onTrim }: { audioFile: File; cues: LyricCue[]; audioRange: { startMs: number; endMs: number } | null; zoom: number; playheadMs: number; activeCueId: string | null; selectedCueId: string | null; onSelect: (cue: LyricCue) => void; onSeek: (options: { timeMs: number }) => void; onTrim: (options: { leftCueIndex: number; ms: number }) => void }) {
	const viewportRef = useRef<HTMLDivElement>(null);
	const sectionStartMs = audioRange?.startMs ?? cues[0]?.startMs ?? 0;
	const sectionEndMs = audioRange?.endMs ?? getTimelineDuration({ cues });
	const durationMs = Math.max(0, sectionEndMs - sectionStartMs);
	const width = Math.max(1200, (durationMs / 1000) * zoom + 112);
	const pxFromSongMs = (ms: number) => ((ms - sectionStartMs) / 1000) * zoom + 56;
	useEffect(() => { const cue = cues.find((candidate) => candidate.id === activeCueId); const viewport = viewportRef.current; if (!cue || !viewport) return; viewport.scrollTo({ left: Math.max(0, ((cue.startMs - sectionStartMs) / 1000) * zoom + 56 - viewport.clientWidth * 0.45), behavior: "smooth" }); }, [activeCueId, cues, sectionStartMs, zoom]);
	const trim = ({ leftCueIndex, event }: { leftCueIndex: number; event: ReactPointerEvent<HTMLButtonElement> }) => { event.preventDefault(); event.stopPropagation(); const target = event.currentTarget; const container = target.closest<HTMLElement>("[data-timeline]"); if (!container) return; const move = (moveEvent: PointerEvent) => { const rect = container.getBoundingClientRect(); onTrim({ leftCueIndex, ms: sectionStartMs + ((moveEvent.clientX - rect.left + container.scrollLeft - 56) / zoom) * 1000 }); }; const end = () => { target.releasePointerCapture(event.pointerId); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); }; target.setPointerCapture(event.pointerId); window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); };
	const seekFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => { if (event.target instanceof HTMLButtonElement) return; const container = event.currentTarget.closest<HTMLElement>("[data-timeline]"); if (!container) return; const rect = container.getBoundingClientRect(); onSeek({ timeMs: Math.min(sectionEndMs, Math.max(sectionStartMs, sectionStartMs + ((event.clientX - rect.left + container.scrollLeft - 56) / zoom) * 1000)) }); };
	return <div ref={viewportRef} data-timeline className="overflow-x-auto"><div className="relative h-72 min-w-full select-none" style={{ width }}><div onPointerDown={seekFromPointer} className="absolute inset-x-0 top-0 h-11 cursor-pointer border-b bg-muted/20">{Array.from({ length: Math.ceil(durationMs / 1000) + 1 }, (_, second) => <span key={second} className="absolute top-3 text-[10px] text-muted-foreground" style={{ left: 56 + second * zoom }}>{formatMs(sectionStartMs + second * 1000)}</span>)}</div><div onPointerDown={seekFromPointer} className="absolute left-14 right-8 top-16 h-28 cursor-pointer overflow-hidden rounded-md border bg-muted/20"><AudioWaveformLane audioFile={audioFile} startMs={sectionStartMs} endMs={sectionEndMs} bucketCount={Math.ceil((durationMs / 1000) * zoom / 3)} /></div><div className="absolute left-14 right-8 top-52 h-14 rounded-md border bg-background">{cues.map((cue, index) => <div key={cue.id} className={cn("group absolute top-1 h-12 overflow-visible rounded-sm border px-2 text-xs leading-[3rem] transition-colors hover:z-20 focus-within:z-20", activeCueId === cue.id ? "border-primary bg-primary/15 text-primary" : selectedCueId === cue.id ? "border-foreground/50 bg-foreground/5" : "bg-muted/40 hover:bg-accent")} style={{ left: pxFromSongMs(cue.startMs) - 56, width: Math.max(28, ((cue.endMs - cue.startMs) / 1000) * zoom) }}><button type="button" className="block max-w-full truncate text-left" onClick={() => onSelect(cue)}>{cue.text}</button>{index < cues.length - 1 ? <button type="button" aria-label={`Drag boundary after ${cue.text}`} onPointerDown={(event) => trim({ leftCueIndex: index, event })} className="absolute -right-1.5 top-0 z-10 h-12 w-3 cursor-ew-resize bg-primary/65 transition-colors hover:bg-primary focus-visible:bg-primary after:absolute after:inset-y-1 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-primary-foreground" /> : null}</div>)}</div><div className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-primary" style={{ left: pxFromSongMs(playheadMs) }} /></div></div>;
}

function AudioWaveformLane({ audioFile, startMs, endMs, bucketCount }: { audioFile: File; startMs: number; endMs: number; bucketCount: number }) { const [peaks, setPeaks] = useState<number[] | null>(null); useEffect(() => { let cancelled = false; const context = new AudioContext(); void audioFile.arrayBuffer().then((buffer) => context.decodeAudioData(buffer)).then((audioBuffer) => { const samples = audioBuffer.getChannelData(0); const startSample = Math.max(0, Math.floor((startMs / 1000) * audioBuffer.sampleRate)); const endSample = Math.min(samples.length, Math.ceil((endMs / 1000) * audioBuffer.sampleRate)); const source = samples.subarray(startSample, endSample); const bucketSize = Math.max(1, Math.floor(source.length / bucketCount)); const nextPeaks = Array.from({ length: bucketCount }, (_, index) => { let peak = 0; const start = index * bucketSize; for (let sampleIndex = start; sampleIndex < Math.min(source.length, start + bucketSize); sampleIndex += 1) peak = Math.max(peak, Math.abs(source[sampleIndex] ?? 0)); return peak; }); if (!cancelled) setPeaks(nextPeaks); }).catch(() => { if (!cancelled) setPeaks([]); }); return () => { cancelled = true; void context.close(); }; }, [audioFile, bucketCount, endMs, startMs]); if (!peaks) return <div className="grid size-full place-items-center text-xs text-muted-foreground">Decoding waveform…</div>; if (!peaks.length) return <div className="grid size-full place-items-center text-xs text-muted-foreground">Waveform unavailable for this file.</div>; return <div aria-label="Audio waveform" className="flex size-full items-center gap-px px-1">{peaks.map((peak, index) => <span key={index} className="min-w-px flex-1 bg-muted-foreground/45" style={{ height: `${Math.max(4, peak * 100)}%` }} />)}</div>; }

function hasAudioRange(section: LyricSection): section is LyricSection & { audioStartMs: number; audioEndMs: number } {
	return typeof section.audioStartMs === "number" && typeof section.audioEndMs === "number" && section.audioEndMs > section.audioStartMs;
}

function getSectionRange({ section, cues }: { section: LyricSection | null; cues: LyricCue[] }): { startMs: number; endMs: number } | null {
	if (section && hasAudioRange(section)) return { startMs: section.audioStartMs, endMs: section.audioEndMs };
	const startMs = cues[0]?.startMs;
	const endMs = cues.at(-1)?.endMs;
	return typeof startMs === "number" && typeof endMs === "number" ? { startMs, endMs } : null;
}

async function createAlignedAudioClip({ file, startMs, endMs }: { file: File; startMs: number; endMs: number }): Promise<File> {
	const context = new AudioContext();
	try {
		const buffer = await context.decodeAudioData(await file.arrayBuffer());
		const startFrame = Math.max(0, Math.floor((startMs / 1000) * buffer.sampleRate));
		const endFrame = Math.min(buffer.length, Math.ceil((endMs / 1000) * buffer.sampleRate));
		if (endFrame <= startFrame) throw new Error("Choose a longer audio range before alignment.");
		const wav = encodeWav({ buffer, startFrame, endFrame });
		return new File([wav], "lyricslop-section.wav", { type: "audio/wav" });
	} finally {
		void context.close();
	}
}

function encodeWav({ buffer, startFrame, endFrame }: { buffer: AudioBuffer; startFrame: number; endFrame: number }): Uint8Array {
	const channels = buffer.numberOfChannels;
	const frames = endFrame - startFrame;
	const bytesPerSample = 2;
	const bytes = new ArrayBuffer(44 + frames * channels * bytesPerSample);
	const view = new DataView(bytes);
	writeWavText({ view, offset: 0, value: "RIFF" });
	view.setUint32(4, 36 + frames * channels * bytesPerSample, true);
	writeWavText({ view, offset: 8, value: "WAVE" });
	writeWavText({ view, offset: 12, value: "fmt " });
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels, true);
	view.setUint32(24, buffer.sampleRate, true);
	view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
	view.setUint16(32, channels * bytesPerSample, true);
	view.setUint16(34, 16, true);
	writeWavText({ view, offset: 36, value: "data" });
	view.setUint32(40, frames * channels * bytesPerSample, true);
	let offset = 44;
	for (let frame = startFrame; frame < endFrame; frame += 1) {
		for (let channel = 0; channel < channels; channel += 1) {
			const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[frame] ?? 0));
			view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
			offset += bytesPerSample;
		}
	}
	return new Uint8Array(bytes);
}

function writeWavText({ view, offset, value }: { view: DataView; offset: number; value: string }): void {
	for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
}
function getCueProgress({ cue, playheadMs }: { cue: LyricCue; playheadMs: number }) { return Math.min(1, Math.max(0, (playheadMs - cue.startMs) / Math.max(1, cue.endMs - cue.startMs))); }
function formatMs(ms: number) { const seconds = Math.max(0, ms) / 1000; return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`; }
