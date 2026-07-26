const DATABASE_NAME = "lyricslop";
const STORE_NAME = "audio";
const ACTIVE_SONG_KEY = "active-song:v1";

export type CachedSong = {
	file: File;
	songName: string;
	savedAt: string;
};

type CachedSongRecord = CachedSong & { key: typeof ACTIVE_SONG_KEY };

export async function loadCachedSong(): Promise<CachedSong | null> {
	const database = await openAudioCache();
	try {
		const record = await request<CachedSongRecord | undefined>(database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(ACTIVE_SONG_KEY));
		if (!record || !(record.file instanceof File)) return null;
		return { file: record.file, songName: record.songName, savedAt: record.savedAt };
	} finally {
		database.close();
	}
}

export async function saveCachedSong({ file, songName }: { file: File; songName: string }): Promise<void> {
	const database = await openAudioCache();
	try {
		await transactionComplete({ transaction: database.transaction(STORE_NAME, "readwrite"), write: (store) => {
			store.put({ key: ACTIVE_SONG_KEY, file, songName, savedAt: new Date().toISOString() } satisfies CachedSongRecord);
		} });
	} finally {
		database.close();
	}
}

function openAudioCache(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const openRequest = window.indexedDB.open(DATABASE_NAME, 1);
		openRequest.onupgradeneeded = () => {
			if (!openRequest.result.objectStoreNames.contains(STORE_NAME)) openRequest.result.createObjectStore(STORE_NAME, { keyPath: "key" });
		};
		openRequest.onsuccess = () => resolve(openRequest.result);
		openRequest.onerror = () => reject(openRequest.error ?? new Error("Could not open the local audio cache."));
	});
}

function request<T>(idbRequest: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		idbRequest.onsuccess = () => resolve(idbRequest.result);
		idbRequest.onerror = () => reject(idbRequest.error ?? new Error("Could not read the local audio cache."));
	});
}

function transactionComplete({ transaction, write }: { transaction: IDBTransaction; write: (store: IDBObjectStore) => void }): Promise<void> {
	return new Promise((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the local audio cache."));
		transaction.onabort = () => reject(transaction.error ?? new Error("Saving the local audio cache was aborted."));
		write(transaction.objectStore(STORE_NAME));
	});
}
