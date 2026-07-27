import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import type { LyricCollection } from "./contracts";

const adapter = new IndexedDBAdapter<LyricCollection>({
	dbName: "lyricslop-collections",
	storeName: "collections",
});

export async function listCollections(): Promise<LyricCollection[]> {
	return (await adapter.getAll()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getCollection(id: string): Promise<LyricCollection | null> {
	return adapter.get(id);
}

export async function saveCollection(collection: LyricCollection): Promise<void> {
	await adapter.set({ key: collection.id, value: collection });
}

export async function removeCollection(id: string): Promise<void> {
	await adapter.remove(id);
}
