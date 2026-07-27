"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	ArrowRight,
	Check,
	FileAudio,
	FolderOpen,
	Grid2X2,
	Layers3,
	Pause,
	Pencil,
	Play,
	Plus,
	SlidersHorizontal,
	Sparkles,
	Trash2,
	WandSparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { FontPicker } from "@/components/ui/font-picker";
import { Input } from "@/components/ui/input";
import { cn } from "@/utils/ui";
import { processMediaAssets } from "@/media/processing";
import { TICKS_PER_SECOND } from "@/wasm";
import type { LockedTemplateRecord } from "@/lyricslop/render/contracts";
import { listLockedTemplates } from "@/lyricslop/render/storage";
import { lockProjectAsTemplate } from "@/lyricslop/template/lock";
import type { LyricslopTemplateSource } from "@/lyricslop/template/contracts";
import {
	createLyricSongDraft,
	type LyricSong,
} from "@/lyricslop/song-library/contracts";
import {
	listLyricSongs,
	removeLyricSong,
	saveLyricSong,
} from "@/lyricslop/song-library/storage";
import { TikTokLayout } from "@/guides/definitions/tiktok-layout";
import { transcribeLyricSong } from "@/lyricslop/song-library/transcribe";
import { SongEditorDialog } from "@/lyricslop/song-library/song-editor-dialog";
import {
	LYRIC_PRESETS,
	getLyricPreset,
	type LyricPreset,
	type LyricPresetId,
} from "@/lyricslop/song-library/presets";
import {
	getLineWords,
	getSectionDisplayColor,
	getSectionDisplayName,
	getSectionRange,
	getSongRange,
	getWordBoundaries,
	snapToWordBoundary,
	type LyricSongRange,
} from "@/lyricslop/song-library/structure";
import { buildQuickCreateProject } from "@/lyricslop/song-library/quick-create-builder";

const FALLBACK_PEAKS = Array.from(
	{ length: 96 },
	(_, index) => 0.18 + ((index * 37) % 64) / 100,
);

type LyricPresetOverrides = {
	style?: Partial<LyricPreset["style"]>;
	display?: LyricPreset["display"];
	formatting?: LyricPreset["formatting"];
	showPunctuation?: boolean;
};

function formatTime(milliseconds: number) {
	const totalSeconds = Math.max(0, milliseconds / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = Math.floor(totalSeconds % 60)
		.toString()
		.padStart(2, "0");
	return `${minutes}:${seconds}`;
}

function formatDuration(milliseconds: number) {
	return `${Math.max(0, milliseconds / 1000).toFixed(1)}s`;
}

function getTemplateSource(
	template: LockedTemplateRecord,
): LyricslopTemplateSource | null {
	if (template.manifest.template.source) {
		return template.manifest.template.source;
	}
	const scene = template.manifest.project.scenes.find(
		(candidate) => candidate.isMain,
	);
	if (!scene) return null;
	const cues = scene.tracks.overlay.flatMap((track) =>
		track.type === "text"
			? track.elements.filter((element) => element.lyricslop?.role === "cue")
			: [],
	);
	const audio = scene.tracks.audio
		.flatMap((track) => track.elements)
		.find((element) => element.lyricslop?.role === "audio");
	const songId = audio?.lyricslop?.masterId ?? cues[0]?.lyricslop?.masterId;
	if (!songId || !audio) return null;
	const startMs = Math.round((audio.trimStart / TICKS_PER_SECOND) * 1000);
	const endMs = Math.round(
		((audio.trimStart + audio.duration) / TICKS_PER_SECOND) * 1000,
	);
	return {
		songId,
		songVersion: audio.lyricslop?.masterVersion ?? 1,
		startMs,
		endMs,
		...(cues[0]?.lyricslop?.sectionId
			? { sectionId: cues[0].lyricslop.sectionId }
			: {}),
	};
}

function getTemplatePreset(template: LockedTemplateRecord): LyricPreset {
	const source = getTemplateSource(template);
	const basePreset = getLyricPreset({
		id: source?.presetId ?? "tiktok-default",
	});
	const scene = template.manifest.project.scenes.find(
		(candidate) => candidate.isMain,
	);
	const cue = scene?.tracks.overlay
		.flatMap((track) => (track.type === "text" ? track.elements : []))
		.find((element) => element.lyricslop?.role === "cue");
	if (!cue) return basePreset;
	const verticalPosition =
		typeof cue.params["transform.positionY"] === "number"
			? cue.params["transform.positionY"]
			: 0;
	return {
		...basePreset,
		name: template.manifest.template.name,
		description: "Locked Studio template",
		style: {
			...basePreset.style,
			fontFamily:
				typeof cue.params.fontFamily === "string"
					? cue.params.fontFamily
					: "TikTok Sans",
			fontSize:
				typeof cue.params.fontSize === "number" ? cue.params.fontSize : 2,
			color:
				typeof cue.params.color === "string" ? cue.params.color : "#ffffff",
			outlineColor:
				typeof cue.params.outlineColor === "string"
					? cue.params.outlineColor
					: "#000000",
			outlineWidth:
				typeof cue.params.outlineWidth === "number"
					? cue.params.outlineWidth
					: 1,
			verticalAlign:
				verticalPosition < -100
					? "top"
					: verticalPosition > 100
						? "bottom"
						: "middle",
		},
		display: cue.lyricslop?.display ?? { mode: "words", wordsPerDisplay: 1 },
		formatting: cue.lyricslop?.formatting ?? "normal",
		showPunctuation: cue.lyricslop?.showPunctuation ?? true,
	};
}

function applyPresetOverrides({
	preset,
	overrides,
}: {
	preset: LyricPreset;
	overrides: LyricPresetOverrides;
}): LyricPreset {
	const isCustom = Object.keys(overrides).length > 0;
	return {
		...preset,
		name: isCustom ? `${preset.name} custom` : preset.name,
		description: isCustom ? "Your saved quick settings" : preset.description,
		style: { ...preset.style, ...overrides.style },
		display: overrides.display ?? preset.display,
		formatting: overrides.formatting ?? preset.formatting,
		showPunctuation: overrides.showPunctuation ?? preset.showPunctuation,
	};
}

function applyFormatting({
	text,
	preset,
}: {
	text: string;
	preset: LyricPreset;
}) {
	const punctuation = preset.showPunctuation
		? text
		: text.replace(/[.,!?;:…"“”„'’()-]/g, "");
	if (preset.formatting === "lowercase") return punctuation.toLowerCase();
	if (preset.formatting === "uppercase") return punctuation.toUpperCase();
	return punctuation;
}

function toFormatting(value: string): LyricPreset["formatting"] {
	return value === "lowercase" || value === "uppercase" ? value : "normal";
}

async function decodePeaks(file: File): Promise<number[]> {
	const AudioContextConstructor =
		window.AudioContext ??
		(
			window as typeof window & {
				webkitAudioContext?: typeof AudioContext;
			}
		).webkitAudioContext;
	if (!AudioContextConstructor) return FALLBACK_PEAKS;
	const context = new AudioContextConstructor();
	try {
		const buffer = await context.decodeAudioData(await file.arrayBuffer());
		const channel = buffer.getChannelData(0);
		const chunkSize = Math.max(1, Math.floor(channel.length / 96));
		return Array.from({ length: 96 }, (_, index) => {
			let peak = 0;
			const start = index * chunkSize;
			const end = Math.min(channel.length, start + chunkSize);
			for (let sample = start; sample < end; sample += 32) {
				peak = Math.max(peak, Math.abs(channel[sample] ?? 0));
			}
			return Math.max(0.08, Math.min(1, peak));
		});
	} catch {
		return FALLBACK_PEAKS;
	} finally {
		await context.close();
	}
}

export function QuickCreate() {
	const router = useRouter();
	const inputRef = useRef<HTMLInputElement>(null);
	const audioRef = useRef<HTMLAudioElement>(null);
	const rangeRef = useRef<LyricSongRange>({ startMs: 0, endMs: 1 });
	const playbackFrameRef = useRef<number | null>(null);
	const [songs, setSongs] = useState<LyricSong[]>([]);
	const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
	const [editorOpen, setEditorOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [lockedTemplates, setLockedTemplates] = useState<
		LockedTemplateRecord[]
	>([]);
	const [templateMode, setTemplateMode] = useState<"new" | "existing">("new");
	const [presetId, setPresetId] = useState<LyricPresetId>("tiktok-default");
	const [presetOverrides, setPresetOverrides] = useState<LyricPresetOverrides>(
		{},
	);
	const [templateName, setTemplateName] = useState("");
	const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
		null,
	);
	const [selectedRangeKind, setSelectedRangeKind] = useState("whole");
	const [range, setRange] = useState<LyricSongRange>({
		startMs: 0,
		endMs: 1,
	});
	const [playheadMs, setPlayheadMs] = useState(0);
	const [isPlaying, setIsPlaying] = useState(false);
	const [showTikTokSafeZones, setShowTikTokSafeZones] = useState(true);
	const [peaks, setPeaks] = useState<number[]>(FALLBACK_PEAKS);

	const selectedSong = useMemo(
		() => songs.find((song) => song.id === selectedSongId) ?? null,
		[selectedSongId, songs],
	);
	const matchingTemplates = useMemo(
		() =>
			selectedSong
				? lockedTemplates.filter(
						(template) =>
							getTemplateSource(template)?.songId === selectedSong.id,
					)
				: [],
		[lockedTemplates, selectedSong],
	);
	const selectedTemplate = useMemo(
		() =>
			matchingTemplates.find(
				(template) => template.id === selectedTemplateId,
			) ?? null,
		[matchingTemplates, selectedTemplateId],
	);
	const basePreset = useMemo(
		() => getLyricPreset({ id: presetId }),
		[presetId],
	);
	const activePreset = useMemo(
		() =>
			templateMode === "existing" && selectedTemplate
				? getTemplatePreset(selectedTemplate)
				: applyPresetOverrides({
						preset: basePreset,
						overrides: presetOverrides,
					}),
		[basePreset, presetOverrides, selectedTemplate, templateMode],
	);
	const boundaries = useMemo(
		() => (selectedSong ? getWordBoundaries({ song: selectedSong }) : [0]),
		[selectedSong],
	);

	useEffect(() => {
		rangeRef.current = range;
	}, [range]);

	useEffect(() => {
		void Promise.all([listLyricSongs(), Promise.resolve(listLockedTemplates())])
			.then(([library, templates]) => {
				setSongs(library);
				setLockedTemplates(templates);
				const firstSong = library[0];
				if (firstSong) {
					const nextRange = getSongRange({ song: firstSong });
					setSelectedSongId(firstSong.id);
					setRange(nextRange);
					setPlayheadMs(nextRange.startMs);
				}
				setLoading(false);
			})
			.catch(() => {
				setLoading(false);
				toast.error("Could not load the local Lyricslop library.");
			});
	}, []);

	const audioUrl = useMemo(
		() => (selectedSong ? URL.createObjectURL(selectedSong.file) : null),
		[selectedSong],
	);

	useEffect(() => {
		if (!audioUrl || !selectedSong) return;
		void decodePeaks(selectedSong.file).then(setPeaks);
		return () => URL.revokeObjectURL(audioUrl);
	}, [audioUrl, selectedSong]);

	useEffect(() => {
		const audio = audioRef.current;
		if (!audio) return;

		const cancelPlaybackFrame = () => {
			if (playbackFrameRef.current !== null) {
				cancelAnimationFrame(playbackFrameRef.current);
				playbackFrameRef.current = null;
			}
		};
		const syncFromAudioClock = () => {
			const activeRange = rangeRef.current;
			const next = Math.round(audio.currentTime * 1000);
			if (next >= activeRange.endMs) {
				audio.currentTime = activeRange.endMs / 1000;
				setPlayheadMs(activeRange.endMs);
				audio.pause();
				return;
			}
			setPlayheadMs(Math.max(activeRange.startMs, next));
			if (!audio.paused) {
				playbackFrameRef.current = requestAnimationFrame(syncFromAudioClock);
			}
		};
		const onPlaying = () => {
			setIsPlaying(true);
			cancelPlaybackFrame();
			syncFromAudioClock();
		};
		const onPause = () => {
			cancelPlaybackFrame();
			setIsPlaying(false);
		};
		const onLoadedMetadata = () => {
			const activeRange = rangeRef.current;
			audio.currentTime = activeRange.startMs / 1000;
			setPlayheadMs(activeRange.startMs);
		};

		audio.addEventListener("playing", onPlaying);
		audio.addEventListener("pause", onPause);
		audio.addEventListener("loadedmetadata", onLoadedMetadata);
		return () => {
			cancelPlaybackFrame();
			audio.removeEventListener("playing", onPlaying);
			audio.removeEventListener("pause", onPause);
			audio.removeEventListener("loadedmetadata", onLoadedMetadata);
		};
	}, [audioUrl]);

	const persistSong = async (next: LyricSong) => {
		setSongs((current) =>
			current.map((song) => (song.id === next.id ? next : song)),
		);
		await saveLyricSong(next);
	};

	const chooseSong = (song: LyricSong) => {
		const nextRange = getSongRange({ song });
		setSelectedSongId(song.id);
		setRange(nextRange);
		setSelectedRangeKind("whole");
		setPlayheadMs(nextRange.startMs);
		setSelectedTemplateId(null);
		setTemplateMode("new");
		setTemplateName("");
	};

	const deleteSong = async (song: LyricSong) => {
		if (
			!window.confirm(
				`Remove “${song.name}” from the local Lyricslop library? This cannot be undone.`,
			)
		) {
			return;
		}
		try {
			await removeLyricSong(song.id);
			const remaining = songs.filter((candidate) => candidate.id !== song.id);
			setSongs(remaining);
			if (song.id === selectedSongId) {
				audioRef.current?.pause();
				const next = remaining[0] ?? null;
				setSelectedSongId(next?.id ?? null);
				const nextRange = next ? getSongRange({ song: next }) : null;
				setRange(nextRange ?? { startMs: 0, endMs: 1 });
				setPlayheadMs(nextRange?.startMs ?? 0);
				setSelectedRangeKind("whole");
				setSelectedTemplateId(null);
				setTemplateMode("new");
				setTemplateName("");
			}
			toast.success("Song removed from the local library.");
		} catch {
			toast.error("Could not remove the song from the local library.");
		}
	};

	const importSong = async (file: File) => {
		setBusy(true);
		try {
			const [asset] = await processMediaAssets({ files: [file] });
			if (!asset || asset.type !== "audio") {
				throw new Error("That file is not a usable audio file.");
			}
			const draft = createLyricSongDraft({
				file,
				durationMs: Math.round((asset.duration ?? 0) * 1000),
			});
			await saveLyricSong(draft);
			setSongs((current) => [draft, ...current]);
			chooseSong(draft);
			try {
				const transcript = await transcribeLyricSong({
					file,
					durationMs: draft.durationMs,
				});
				const song = {
					...transcript,
					id: draft.id,
					createdAt: draft.createdAt,
				};
				await saveLyricSong(song);
				setSongs((current) =>
					current.map((candidate) =>
						candidate.id === song.id ? song : candidate,
					),
				);
				chooseSong(song);
				toast.success("Lyrics detected. Correct the draft and re-align once.");
			} catch (error) {
				toast.error(
					error instanceof Error
						? `${error.message} The recoverable song draft was kept.`
						: "Transcription failed. The recoverable song draft was kept.",
				);
			}
			setEditorOpen(true);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Song import failed.",
			);
		} finally {
			setBusy(false);
		}
	};

	const selectRange = ({
		next,
		kind,
	}: {
		next: LyricSongRange;
		kind: string;
	}) => {
		setRange(next);
		setSelectedRangeKind(kind);
		setTemplateName("");
		setPlayheadMs(next.startMs);
		const audio = audioRef.current;
		if (audio) {
			audio.pause();
			audio.currentTime = next.startMs / 1000;
		}
	};

	const selectExistingTemplate = (template: LockedTemplateRecord) => {
		const source = getTemplateSource(template);
		if (!source) return;
		setSelectedTemplateId(template.id);
		setTemplateName("");
		selectRange({
			next: {
				startMs: source.startMs,
				endMs: source.endMs,
				...(source.sectionId ? { sectionId: source.sectionId } : {}),
			},
			kind: `template:${template.id}`,
		});
	};

	const togglePlayback = useCallback(async () => {
		const audio = audioRef.current;
		if (!audio) return;
		if (!audio.paused) {
			audio.pause();
			return;
		}
		const audioPositionMs = Math.round(audio.currentTime * 1000);
		const shouldRestartAtRangeStart =
			playheadMs < range.startMs || playheadMs >= range.endMs;
		const targetMs = shouldRestartAtRangeStart
			? range.startMs
			: Math.abs(audioPositionMs - playheadMs) > 80
				? playheadMs
				: audioPositionMs;
		audio.currentTime = targetMs / 1000;
		setPlayheadMs(targetMs);
		await audio.play();
	}, [playheadMs, range.endMs, range.startMs]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (
				event.code !== "Space" ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey
			) {
				return;
			}
			const target = event.target instanceof Element ? event.target : null;
			if (
				target?.closest(
					'input, textarea, select, button, [contenteditable="true"]',
				)
			) {
				return;
			}
			event.preventDefault();
			void togglePlayback();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [togglePlayback]);

	const previewText = useMemo(() => {
		if (!selectedSong) return "";
		const groups = selectedSong.lines.flatMap((line) => {
			const words = getLineWords({ song: selectedSong, line }).filter(
				(word) => word.startMs >= range.startMs && word.endMs <= range.endMs,
			);
			if (words.length === 0) return [];
			const count =
				activePreset.display.mode === "line"
					? words.length
					: Math.max(1, activePreset.display.wordsPerDisplay ?? 1);
			return Array.from(
				{ length: Math.ceil(words.length / count) },
				(_, index) => {
					const chunk = words.slice(index * count, index * count + count);
					return {
						startMs: chunk[0]?.startMs ?? 0,
						endMs: chunk.at(-1)?.endMs ?? 0,
						text: chunk.map((word) => word.text).join(" "),
					};
				},
			);
		});
		const group = groups.find(
			(candidate) =>
				playheadMs >= candidate.startMs && playheadMs < candidate.endMs,
		);
		return group
			? applyFormatting({ text: group.text, preset: activePreset })
			: "";
	}, [activePreset, playheadMs, range.endMs, range.startMs, selectedSong]);

	const rangeLabel = useMemo(() => {
		if (!selectedSong) return "Song range";
		if (selectedRangeKind === "whole") return "Whole song";
		if (selectedRangeKind === "custom") return "Custom range";
		const section = selectedSong.sections.find(
			(candidate) => candidate.id === range.sectionId,
		);
		return section
			? getSectionDisplayName({ song: selectedSong, section })
			: "Template range";
	}, [range.sectionId, selectedRangeKind, selectedSong]);

	const defaultProjectName = selectedSong
		? `${selectedSong.name} — ${rangeLabel} — ${activePreset.name}`
		: "Lyricslop template";
	const projectName = templateName.trim() || defaultProjectName;

	const selectPreset = (id: LyricPresetId) => {
		setPresetId(id);
		setPresetOverrides({});
		setTemplateName("");
	};

	const updatePresetOverrides = (next: LyricPresetOverrides) => {
		setPresetOverrides((current) => ({
			...current,
			...next,
			...(next.style ? { style: { ...current.style, ...next.style } } : {}),
		}));
	};

	const fineTune = async () => {
		if (!selectedSong) return;
		if (templateMode === "existing" && selectedTemplate) {
			router.push(`/editor/${selectedTemplate.projectId}`);
			return;
		}
		setBusy(true);
		try {
			const result = await buildQuickCreateProject({
				song: selectedSong,
				range,
				preset: activePreset,
				name: projectName,
			});
			router.push(`/editor/${result.projectId}`);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not create the Studio project.",
			);
		} finally {
			setBusy(false);
		}
	};

	const createVideo = async () => {
		if (!selectedSong) return;
		if (templateMode === "existing" && selectedTemplate) {
			router.push(`/templates/${selectedTemplate.id}/render`);
			return;
		}
		setBusy(true);
		try {
			const result = await buildQuickCreateProject({
				song: selectedSong,
				range,
				preset: activePreset,
				name: projectName,
			});
			const { EditorCore } = await import("@/core");
			const project = EditorCore.getInstance().project.getActive();
			const locked = lockProjectAsTemplate({
				project,
				template: result.template,
			});
			router.push(`/templates/${locked.templateId}/render`);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not create the lyric video template.",
			);
		} finally {
			setBusy(false);
		}
	};

	if (loading) {
		return (
			<main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
				Loading your song library…
			</main>
		);
	}

	return (
		<main className="min-h-screen bg-background text-foreground">
			{/* The timed lyrics in the adjacent preview are the audio transcript. */}
			{/* eslint-disable-next-line jsx-a11y/media-has-caption */}
			{audioUrl ? <audio ref={audioRef} src={audioUrl} preload="auto" /> : null}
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

			<div className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
				<header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
					<div>
						<p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
							Lyricslop
						</p>
						<h1 className="mt-1 text-xl font-semibold">Quick Create</h1>
					</div>
					<div className="flex items-center gap-2">
						<Button
							variant="outline"
							size="sm"
							onClick={() => inputRef.current?.click()}
							disabled={busy}
						>
							<Plus className="size-4" />
							Add song
						</Button>
						<Button asChild variant="outline" size="sm">
							<Link href="/collections">
								<Layers3 className="size-4" />
								Collections
							</Link>
						</Button>
						<Button asChild variant="outline" size="sm">
							<Link href="/projects">
								<FolderOpen className="size-4" />
								Advanced Studio
							</Link>
						</Button>
					</div>
				</header>

				{songs.length === 0 ? (
					<section className="mx-auto mt-20 max-w-xl rounded-xl border border-dashed p-10 text-center">
						<FileAudio className="mx-auto size-8 text-muted-foreground" />
						<h2 className="mt-4 text-xl font-semibold">Add your first song</h2>
						<p className="mt-2 text-sm leading-6 text-muted-foreground">
							ElevenLabs detects the lyrics and timings. You correct the artist
							text once, mark Hook and Verse, then reuse the song forever.
						</p>
						<Button
							className="mt-6"
							onClick={() => inputRef.current?.click()}
							disabled={busy}
						>
							{busy ? "Scanning song…" : "Upload MP3"}
						</Button>
					</section>
				) : (
					<div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px]">
						<div className="space-y-7">
							<section className="rounded-lg border p-4 sm:p-5">
								<div className="flex flex-wrap items-start justify-between gap-4">
									<div>
										<p className="text-xs font-medium text-muted-foreground uppercase">
											1. Song
										</p>
										<div className="mt-3 flex flex-wrap gap-2">
											{songs.map((song) => (
												<div
													key={song.id}
													className={cn(
														"group flex items-stretch gap-1 rounded-md border p-1 transition-colors",
														song.id === selectedSongId
															? "border-primary bg-primary/10"
															: "hover:bg-muted",
													)}
												>
													<button
														type="button"
														onClick={() => chooseSong(song)}
														className="flex min-h-14 items-center gap-3 px-3 py-2 text-left"
													>
														<FileAudio className="size-4 shrink-0" />
														<span>
															<span className="block text-sm font-medium">
																{song.name}
															</span>
															<span className="mt-0.5 block text-xs text-muted-foreground">
																{formatTime(song.durationMs)}
															</span>
														</span>
													</button>
													<Button
														aria-label={`Delete ${song.name}`}
														className="mr-1 self-center text-muted-foreground opacity-70 hover:text-destructive group-hover:opacity-100"
														size="icon"
														variant="ghost"
														onClick={() => void deleteSong(song)}
													>
														<Trash2 className="size-4" />
													</Button>
												</div>
											))}
										</div>
									</div>
									{selectedSong ? (
										<Button
											variant="outline"
											size="sm"
											onClick={() => setEditorOpen(true)}
										>
											<Pencil className="size-4" />
											Edit lyrics
										</Button>
									) : null}
								</div>
								{selectedSong?.status !== "ready" ? (
									<div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
										This song is saved as a draft. Correct it and run Re-align
										timings before creating a template.
									</div>
								) : (
									<div className="mt-4 flex items-center gap-2 text-sm text-emerald-400">
										<Check className="size-4" />
										Artist lyrics and ElevenLabs timings are ready.
									</div>
								)}
							</section>

							{selectedSong ? (
								<>
									<section className="rounded-lg border p-4 sm:p-5">
										<div className="flex flex-wrap items-center justify-between gap-3">
											<div>
												<p className="text-xs font-medium text-muted-foreground uppercase">
													2. Pick the moment
												</p>
												<p className="mt-1 text-sm text-muted-foreground">
													Use a saved song part or set a custom range. Handles
													snap to word boundaries.
												</p>
											</div>
											<span className="rounded bg-muted px-2 py-1 text-sm">
												{rangeLabel} · {formatTime(range.startMs)}–
												{formatTime(range.endMs)} ·{" "}
												{formatDuration(range.endMs - range.startMs)}
											</span>
										</div>

										<div className="mt-5 flex flex-wrap gap-2">
											<Button
												variant={
													selectedRangeKind === "whole" ? "default" : "outline"
												}
												size="sm"
												onClick={() =>
													selectRange({
														next: getSongRange({ song: selectedSong }),
														kind: "whole",
													})
												}
											>
												Whole song
											</Button>
											{selectedSong.sections.map((section) => {
												const sectionRange = getSectionRange({
													song: selectedSong,
													section,
												});
												if (!sectionRange) return null;
												return (
													<Button
														key={section.id}
														variant={
															range.sectionId === section.id
																? "default"
																: "outline"
														}
														size="sm"
														onClick={() =>
															selectRange({
																next: sectionRange,
																kind: section.id,
															})
														}
													>
														<span
															className="size-2 rounded-full"
															style={{
																backgroundColor: getSectionDisplayColor({
																	song: selectedSong,
																	section,
																}),
															}}
														/>
														{getSectionDisplayName({
															song: selectedSong,
															section,
														})}{" "}
														·{" "}
														{formatDuration(
															sectionRange.endMs - sectionRange.startMs,
														)}
													</Button>
												);
											})}
											<Button
												variant={
													selectedRangeKind === "custom" ? "default" : "outline"
												}
												size="sm"
												onClick={() => {
													const startMs = boundaries[0] ?? 0;
													const target = Math.min(
														selectedSong.durationMs,
														startMs + 15_000,
													);
													const endMs = snapToWordBoundary({
														valueMs: target,
														boundaries,
													});
													selectRange({
														next: {
															startMs,
															endMs: Math.max(startMs + 40, endMs),
														},
														kind: "custom",
													});
												}}
											>
												Custom range
											</Button>
										</div>

										<div className="mt-5 rounded border bg-muted/30 p-3">
											<div className="relative flex h-20 items-center gap-px overflow-hidden rounded bg-background px-1">
												{peaks.map((height, index) => (
													<span
														key={index}
														className="w-full rounded-full bg-muted-foreground/45"
														style={{ height: `${height * 100}%` }}
													/>
												))}
												<div
													className="pointer-events-none absolute inset-y-0 border-2 border-primary bg-primary/10"
													style={{
														left: `${(range.startMs / selectedSong.durationMs) * 100}%`,
														width: `${((range.endMs - range.startMs) / selectedSong.durationMs) * 100}%`,
													}}
												/>
											</div>
											<div className="mt-4 grid gap-3 sm:grid-cols-2">
												<label className="grid gap-1 text-xs text-muted-foreground">
													Start · {formatTime(range.startMs)}
													<input
														aria-label="Custom range start"
														className="w-full accent-primary"
														type="range"
														min={0}
														max={selectedSong.durationMs}
														value={range.startMs}
														disabled={templateMode === "existing"}
														onChange={(event) => {
															const snapped = snapToWordBoundary({
																valueMs: Number(event.target.value),
																boundaries,
															});
															selectRange({
																next: {
																	startMs: Math.min(snapped, range.endMs - 40),
																	endMs: range.endMs,
																},
																kind: "custom",
															});
														}}
													/>
												</label>
												<label className="grid gap-1 text-xs text-muted-foreground">
													End · {formatTime(range.endMs)}
													<input
														aria-label="Custom range end"
														className="w-full accent-primary"
														type="range"
														min={0}
														max={selectedSong.durationMs}
														value={range.endMs}
														disabled={templateMode === "existing"}
														onChange={(event) => {
															const snapped = snapToWordBoundary({
																valueMs: Number(event.target.value),
																boundaries,
															});
															selectRange({
																next: {
																	startMs: range.startMs,
																	endMs: Math.max(range.startMs + 40, snapped),
																},
																kind: "custom",
															});
														}}
													/>
												</label>
											</div>
										</div>
									</section>

									<section className="rounded-lg border p-4 sm:p-5">
										<div className="flex flex-wrap items-center justify-between gap-3">
											<div>
												<p className="text-xs font-medium text-muted-foreground uppercase">
													3. Template
												</p>
												<p className="mt-1 text-sm text-muted-foreground">
													Start from a style or reuse a locked template for this
													song.
												</p>
											</div>
											<div className="flex rounded-md border p-1">
												<Button
													size="sm"
													variant={
														templateMode === "new" ? "secondary" : "ghost"
													}
													onClick={() => {
														setTemplateMode("new");
														setSelectedTemplateId(null);
													}}
												>
													New from style
												</Button>
												<Button
													size="sm"
													variant={
														templateMode === "existing" ? "secondary" : "ghost"
													}
													onClick={() => setTemplateMode("existing")}
												>
													My templates
												</Button>
											</div>
										</div>

										{templateMode === "new" ? (
											<>
												<div className="mt-4 grid gap-2 sm:grid-cols-3">
													{LYRIC_PRESETS.map((preset) => (
														<button
															key={preset.id}
															type="button"
															onClick={() => selectPreset(preset.id)}
															className={cn(
																"rounded-md border p-3 text-left transition-colors",
																presetId === preset.id
																	? "border-primary bg-primary/10"
																	: "hover:bg-muted",
															)}
														>
															<p className="font-medium">{preset.name}</p>
															<p className="mt-1 text-xs text-muted-foreground">
																{preset.description}
															</p>
															<div className="mt-3 flex h-12 items-center justify-center rounded bg-black px-2 text-center text-xs font-semibold text-white">
																{preset.preview}
															</div>
														</button>
													))}
												</div>

												<section className="mt-4 rounded-md border bg-muted/20 p-4">
													<div className="flex flex-wrap items-start justify-between gap-3">
														<div>
															<p className="text-sm font-medium">
																Quick settings
															</p>
															<p className="mt-1 text-xs text-muted-foreground">
																Customize {basePreset.name}; this exact style is
																saved with your next template.
															</p>
														</div>
														<Button
															variant="ghost"
															size="sm"
															disabled={
																Object.keys(presetOverrides).length === 0
															}
															onClick={() => {
																setPresetOverrides({});
																setTemplateName("");
															}}
														>
															Reset to preset
														</Button>
													</div>

													<div className="mt-4 grid gap-3 sm:grid-cols-2">
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Font
															</span>
															<FontPicker
																defaultValue={activePreset.style.fontFamily}
																onValueChange={(fontFamily) =>
																	updatePresetOverrides({
																		style: { fontFamily },
																	})
																}
															/>
														</div>
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Colour
															</span>
															<ColorPicker
																value={activePreset.style.color.replace(
																	/^#/,
																	"",
																)}
																onChange={(hex) =>
																	updatePresetOverrides({
																		style: { color: `#${hex}` },
																	})
																}
															/>
														</div>
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Font size
															</span>
															<Input
																aria-label="Quick template font size"
																min={0.5}
																max={12}
																step={0.1}
																type="number"
																value={activePreset.style.fontSize}
																onChange={(event) => {
																	const fontSize = Number(event.target.value);
																	if (Number.isFinite(fontSize)) {
																		updatePresetOverrides({
																			style: { fontSize },
																		});
																	}
																}}
															/>
														</div>
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Outline · black
															</span>
															<Input
																aria-label="Quick template outline width"
																min={0}
																max={8}
																step={0.1}
																type="number"
																value={activePreset.style.outlineWidth}
																onChange={(event) => {
																	const outlineWidth = Number(
																		event.target.value,
																	);
																	if (Number.isFinite(outlineWidth)) {
																		updatePresetOverrides({
																			style: {
																				outlineColor: "#000000",
																				outlineWidth,
																			},
																		});
																	}
																}}
															/>
														</div>
													</div>

													<div className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2">
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Words at once
															</span>
															<Input
																aria-label="Quick template words at once"
																min={1}
																max={12}
																step={1}
																type="number"
																disabled={activePreset.display.mode === "line"}
																value={Math.max(
																	1,
																	activePreset.display.wordsPerDisplay ?? 1,
																)}
																onChange={(event) => {
																	const wordsPerDisplay = Math.min(
																		12,
																		Math.max(
																			1,
																			Math.round(Number(event.target.value)),
																		),
																	);
																	if (Number.isFinite(wordsPerDisplay)) {
																		updatePresetOverrides({
																			display: {
																				mode: "words",
																				wordsPerDisplay,
																			},
																		});
																	}
																}}
															/>
														</div>
														<div className="grid content-end gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Display
															</span>
															<Button
																aria-pressed={
																	activePreset.display.mode === "line"
																}
																variant={
																	activePreset.display.mode === "line"
																		? "secondary"
																		: "outline"
																}
																onClick={() => {
																	const wordsPerDisplay = Math.max(
																		1,
																		activePreset.display.wordsPerDisplay ?? 1,
																	);
																	updatePresetOverrides({
																		display:
																			activePreset.display.mode === "line"
																				? { mode: "words", wordsPerDisplay }
																				: { mode: "line", wordsPerDisplay },
																	});
																}}
															>
																Line by line
															</Button>
														</div>
														<div className="grid gap-1.5 text-sm">
															<span className="text-muted-foreground">
																Letter case
															</span>
															<select
																aria-label="Quick template letter case"
																className="h-9 rounded-md border bg-background px-3 text-sm"
																value={activePreset.formatting}
																onChange={(event) =>
																	updatePresetOverrides({
																		formatting: toFormatting(
																			event.target.value,
																		),
																	})
																}
															>
																<option value="normal">Normal</option>
																<option value="lowercase">lowercase</option>
																<option value="uppercase">ALL CAPS</option>
															</select>
														</div>
														<div className="flex items-center gap-2 self-end rounded-md border bg-background px-3 py-2.5 text-sm">
															<input
																aria-label="Show punctuation"
																checked={activePreset.showPunctuation}
																type="checkbox"
																onChange={(event) =>
																	updatePresetOverrides({
																		showPunctuation: event.target.checked,
																	})
																}
															/>
															Show punctuation
														</div>
													</div>

													<div className="mt-4 grid gap-1.5 border-t pt-4 text-sm">
														<span className="text-muted-foreground">
															Template name
														</span>
														<Input
															aria-label="Quick template name"
															placeholder={defaultProjectName}
															value={templateName}
															onChange={(event) =>
																setTemplateName(event.target.value)
															}
														/>
														<p className="text-xs text-muted-foreground">
															Create video locks this exact setup into My
															templates.
														</p>
													</div>
												</section>
											</>
										) : matchingTemplates.length > 0 ? (
											<div className="mt-4 grid gap-2 sm:grid-cols-2">
												{matchingTemplates.map((template) => {
													const source = getTemplateSource(template);
													return (
														<button
															key={template.id}
															type="button"
															onClick={() => selectExistingTemplate(template)}
															className={cn(
																"rounded-md border p-3 text-left transition-colors",
																selectedTemplateId === template.id
																	? "border-primary bg-primary/10"
																	: "hover:bg-muted",
															)}
														>
															<p className="font-medium">
																{template.manifest.template.name}
															</p>
															<p className="mt-1 text-xs text-muted-foreground">
																{source
																	? `${formatTime(source.startMs)}–${formatTime(source.endMs)} · ${formatDuration(source.endMs - source.startMs)}`
																	: "Locked Studio template"}
															</p>
														</button>
													);
												})}
											</div>
										) : (
											<div className="mt-4 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
												No locked templates for this song yet. Create one from a
												style first.
											</div>
										)}

										<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
											<p className="text-sm text-muted-foreground">
												Fine tune placement, typography or timeline cuts in the
												full Studio.
											</p>
											<Button
												variant="outline"
												size="sm"
												onClick={() => void fineTune()}
												disabled={
													busy ||
													selectedSong.status !== "ready" ||
													(templateMode === "existing" && !selectedTemplate)
												}
											>
												<SlidersHorizontal className="size-4" />
												Fine tune in Studio
											</Button>
										</div>
									</section>
								</>
							) : null}
						</div>

						<aside className="space-y-5 lg:sticky lg:top-5 lg:self-start">
							<section className="overflow-hidden rounded-lg border">
								<div className="flex items-center justify-between border-b px-4 py-3">
									<div>
										<p className="text-sm font-medium">Live preview</p>
										<p className="text-xs text-muted-foreground">
											Real song timing
										</p>
									</div>
									<Button
										size="icon"
										variant="ghost"
										aria-label={isPlaying ? "Pause preview" : "Play preview"}
										onClick={() => void togglePlayback()}
									>
										{isPlaying ? <Pause /> : <Play />}
									</Button>
								</div>
								<div className="relative mx-auto aspect-[9/16] max-h-[520px] w-full max-w-[292px] overflow-hidden bg-black p-4 text-white">
									<div
										className={cn(
											"relative z-10 flex h-full text-center",
											activePreset.style.verticalAlign === "top"
												? "items-start pt-[26%]"
												: activePreset.style.verticalAlign === "bottom"
													? "items-end pb-[10%]"
													: "items-center",
										)}
									>
										<p
											className="mx-auto max-w-[88%] leading-snug"
											style={{
												fontFamily: activePreset.style.fontFamily,
												fontSize: `${Math.max(14, activePreset.style.fontSize * 13)}px`,
												fontWeight: activePreset.style.fontWeight,
												color: activePreset.style.color,
												WebkitTextStroke: `${Math.max(0, activePreset.style.outlineWidth)}px ${activePreset.style.outlineColor}`,
												paintOrder: "stroke fill",
											}}
										>
											{previewText}
										</p>
									</div>
									{showTikTokSafeZones ? (
										<div className="pointer-events-none absolute inset-0 z-20 opacity-45">
											<TikTokLayout />
										</div>
									) : null}
								</div>
								<div className="border-t px-4 py-3">
									<div className="mb-3 flex items-center justify-between gap-3">
										<p className="text-xs text-muted-foreground">
											Press Space to play or pause
										</p>
										<Button
											aria-pressed={showTikTokSafeZones}
											size="sm"
											variant={showTikTokSafeZones ? "secondary" : "outline"}
											onClick={() =>
												setShowTikTokSafeZones((visible) => !visible)
											}
										>
											<Grid2X2 className="size-3.5" />
											Safe zones
										</Button>
									</div>
									<input
										aria-label="Preview playhead"
										className="w-full accent-primary"
										type="range"
										min={range.startMs}
										max={Math.max(range.startMs + 1, range.endMs)}
										value={Math.min(range.endMs, playheadMs)}
										onChange={(event) => {
											const next = Number(event.target.value);
											setPlayheadMs(next);
											const audio = audioRef.current;
											if (audio) {
												audio.pause();
												audio.currentTime = next / 1000;
											}
										}}
									/>
									<div className="mt-2 flex justify-between text-xs text-muted-foreground">
										<span>{formatTime(playheadMs)}</span>
										<span>{rangeLabel}</span>
									</div>
								</div>
							</section>

							<section className="rounded-lg border p-4">
								<div className="flex items-center gap-2">
									<Sparkles className="size-4" />
									<p className="text-sm font-medium">Next: replace footage</p>
								</div>
								<p className="mt-2 text-xs leading-5 text-muted-foreground">
									The next screen accepts a local video or public link, loops
									short footage and renders the final MP4.
								</p>
							</section>

							<Button
								className="w-full"
								size="lg"
								onClick={() => void createVideo()}
								disabled={
									busy ||
									!selectedSong ||
									selectedSong.status !== "ready" ||
									(templateMode === "existing" && !selectedTemplate)
								}
							>
								<WandSparkles className="size-4" />
								{busy ? "Preparing template…" : "Create video"}
								<ArrowRight className="size-4" />
							</Button>
						</aside>
					</div>
				)}
			</div>

			{editorOpen ? (
				<SongEditorDialog
					song={selectedSong}
					open
					onOpenChange={setEditorOpen}
					onSongChange={persistSong}
					primaryAction={{
						label: "Use in Quick Create",
						onAction: async (song) => {
							await persistSong(song);
							setEditorOpen(false);
							chooseSong(song);
						},
					}}
				/>
			) : null}
		</main>
	);
}
