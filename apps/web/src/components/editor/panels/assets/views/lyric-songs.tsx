"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelView } from "./base-panel";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import {
	createLyricSongDraft,
	type LyricSong,
} from "@/lyricslop/song-library/contracts";
import {
	listLyricSongs,
	saveLyricSong,
} from "@/lyricslop/song-library/storage";
import { transcribeLyricSong } from "@/lyricslop/song-library/transcribe";
import { insertLyricSongIntoTimeline } from "@/lyricslop/song-library/insert";
import { normalizeSections } from "@/lyricslop/song-library/structure";
import { SongEditorDialog } from "@/lyricslop/song-library/song-editor-dialog";
import { useAssetsPanelStore } from "../assets-panel-store";

export function LyricSongsView() {
	const editor = useEditor();
	const activeProject = useEditor((state) => state.project.getActiveOrNull());
	const mediaAssets = useEditor((state) => state.media.getAssets());
	const inputRef = useRef<HTMLInputElement>(null);
	const [songs, setSongs] = useState<LyricSong[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [isEditorOpen, setIsEditorOpen] = useState(false);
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

	useEffect(() => {
		void listLyricSongs()
			.then((library) => {
				setSongs(library);
				setSelectedId((current) => current ?? library[0]?.id ?? null);
			})
			.catch(() => toast.error("Could not load lyric song library."));
	}, []);

	const persist = async (next: LyricSong) => {
		setSongs((current) =>
			current.map((song) => (song.id === next.id ? next : song)),
		);
		await saveLyricSong(next);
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
			setSelectedId(draft.id);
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
				toast.success("Lyrics scanned. Correct the draft and re-align once.");
			} catch (error) {
				toast.error(
					error instanceof Error
						? `${error.message} The recoverable song draft was kept.`
						: "Transcription failed. The recoverable song draft was kept.",
				);
			}
			setIsEditorOpen(true);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Lyric import failed.",
			);
		} finally {
			setBusy(false);
		}
	};

	const addToTimeline = async (song: LyricSong) => {
		if (!activeProject) return;
		setBusy(true);
		try {
			let media = mediaAssets.find(
				(asset) =>
					asset.type === "audio" &&
					asset.file.name === song.file.name &&
					asset.file.size === song.file.size,
			);
			if (!media) {
				const [processed] = await processMediaAssets({ files: [song.file] });
				if (!processed) throw new Error("Could not prepare song audio.");
				media =
					(await editor.media.addMediaAsset({
						projectId: activeProject.metadata.id,
						asset: processed,
					})) ?? undefined;
			}
			if (!media) throw new Error("Could not save song audio to this project.");
			const readySong = {
				...song,
				sections: normalizeSections({ song, sections: song.sections }),
			};
			await persist(readySong);
			insertLyricSongIntoTimeline({
				editor,
				song: readySong,
				mediaAsset: media,
				replaceExistingLyricTimeline: true,
			});
			setIsEditorOpen(false);
			clearRequestedLyricSongEditor();
			toast.success(
				"Lyric timeline replaced with one linked audio and lyric source.",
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

	return (
		<PanelView
			title="Lyric songs"
			actions={
				<Button
					size="sm"
					onClick={() => inputRef.current?.click()}
					disabled={busy}
				>
					{busy ? "Scanning…" : "Import song"}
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
						Import a song with lyric captions. ElevenLabs scans it once; the
						recoverable master stays in your local library.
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
									onClick={() => setSelectedId(song.id)}
								>
									<div className="truncate font-medium">{song.name}</div>
									<div className="mt-1 text-xs text-muted-foreground">
										{song.lines.length} lines · {song.sections.length} sections
										· {song.status}
									</div>
								</button>
								<Button
									size="icon"
									variant="ghost"
									aria-label={`Edit ${song.name} lyrics`}
									onClick={() => {
										setSelectedId(song.id);
										setIsEditorOpen(true);
									}}
								>
									<Pencil className="size-4" />
								</Button>
							</div>
						))}
					</div>
				)}
			</div>

			{isEditorOpen || requestedLyricSongEditorId ? (
				<SongEditorDialog
					key={selected?.id ?? "no-song"}
					song={selected}
					open
					onOpenChange={(open) => {
						setIsEditorOpen(open);
						if (!open) {
							if (requestedLyricSongEditorId) {
								setSelectedId(requestedLyricSongEditorId);
							}
							clearRequestedLyricSongEditor();
						}
					}}
					onSongChange={persist}
					primaryAction={
						activeProject
							? {
									label: "Replace lyric timeline with this song",
									onAction: addToTimeline,
								}
							: undefined
					}
				/>
			) : null}
		</PanelView>
	);
}
