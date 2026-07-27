import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import type { LyricSong } from "./contracts";

const adapter = new IndexedDBAdapter<LyricSong>({
	dbName: "lyricslop-song-library",
	storeName: "songs",
});

export async function listLyricSongs(): Promise<LyricSong[]> {
	const songs = await adapter.getAll();
	return songs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveLyricSong(song: LyricSong): Promise<void> {
	await adapter.set({ key: song.id, value: song });
}

export async function removeLyricSong(songId: string): Promise<void> {
	await adapter.remove(songId);
}
