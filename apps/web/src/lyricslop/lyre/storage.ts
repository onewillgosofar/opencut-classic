/**
 * IndexedDB storage for LyricDocuments.
 * Similar to song-library/storage.ts but for agent-operated documents.
 */

import type { LyricDocument } from "./contracts";

const DB_NAME = "lyre-documents";
const DB_VERSION = 1;
const STORE_NAME = "documents";

function openDB(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result);
		
		request.onupgradeneeded = (event) => {
			const db = (event.target as IDBOpenDBRequest).result;
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
				store.createIndex("updatedAt", "updatedAt", { unique: false });
			}
		};
	});
}

export async function saveDocument(doc: LyricDocument): Promise<void> {
	const db = await openDB();
	const tx = db.transaction(STORE_NAME, "readwrite");
	const store = tx.objectStore(STORE_NAME);
	
	return new Promise((resolve, reject) => {
		const request = store.put(doc);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve();
	});
}

export async function getDocument(id: string): Promise<LyricDocument | null> {
	const db = await openDB();
	const tx = db.transaction(STORE_NAME, "readonly");
	const store = tx.objectStore(STORE_NAME);
	
	return new Promise((resolve, reject) => {
		const request = store.get(id);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result || null);
	});
}

export async function listDocuments(): Promise<LyricDocument[]> {
	const db = await openDB();
	const tx = db.transaction(STORE_NAME, "readonly");
	const store = tx.objectStore(STORE_NAME);
	const index = store.index("updatedAt");
	
	return new Promise((resolve, reject) => {
		const request = index.openCursor(null, "prev"); // Most recent first
		const results: LyricDocument[] = [];
		
		request.onerror = () => reject(request.error);
		request.onsuccess = (event) => {
			const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
			if (cursor) {
				results.push(cursor.value);
				cursor.continue();
			} else {
				resolve(results);
			}
		};
	});
}

export async function deleteDocument(id: string): Promise<void> {
	const db = await openDB();
	const tx = db.transaction(STORE_NAME, "readwrite");
	const store = tx.objectStore(STORE_NAME);
	
	return new Promise((resolve, reject) => {
		const request = store.delete(id);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve();
	});
}
