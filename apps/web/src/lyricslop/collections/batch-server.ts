import "server-only";

import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { File as NodeFile } from "node:buffer";
import type { LyricslopTemplateManifest } from "@/lyricslop/template/contracts";
import { createRenderJob, getRenderFile, getRenderJob } from "@/lyricslop/render/server";
import type { CollectionBatch, CollectionBatchJob, ScoutCandidate } from "./contracts";

type PersistedBatch = CollectionBatch & {
	manifest: LyricslopTemplateManifest;
	media: Array<{ id: string; fileName: string }>;
	jobSources: Record<string, string>;
	origin: string;
};

const ROOT = path.join(homedir(), "Library", "Application Support", "Lyricslop", "batches");
const runtime = globalThis as typeof globalThis & {
	__lyricslopBatchQueue?: Promise<void>;
	__lyricslopBatchHydration?: Promise<void>;
};

function safeFileName(value: string) {
	return value.replaceAll(/[^a-z0-9._-]/gi, "-");
}

function batchDirectory(batchId: string) {
	return path.join(ROOT, safeFileName(batchId));
}

function batchFile(batchId: string) {
	return path.join(batchDirectory(batchId), "job.json");
}

async function persist(batch: PersistedBatch) {
	batch.updatedAt = new Date().toISOString();
	await mkdir(batchDirectory(batch.id), { recursive: true });
	await writeFile(batchFile(batch.id), JSON.stringify(batch, null, 2));
}

async function readBatch(batchId: string): Promise<PersistedBatch | null> {
	try {
		const raw = await readFile(batchFile(batchId), "utf8");
		return JSON.parse(raw) as PersistedBatch;
	} catch {
		return null;
	}
}

async function waitForRender({ renderJobId, onUpdate }: { renderJobId: string; onUpdate: (job: CollectionBatchJob) => Promise<void> }) {
	for (;;) {
		const render = getRenderJob({ id: renderJobId });
		if (!render) throw new Error("The local render worker lost this job.");
		await onUpdate({
			id: "",
			batchId: "",
			candidateId: "",
			status: render.status,
			progress: render.progress,
			message: render.message,
			...(render.error ? { sourceError: render.error } : {}),
			attempts: 1,
		});
		if (render.status === "completed" || render.status === "failed") return render;
		await new Promise((resolve) => setTimeout(resolve, 650));
	}
}

async function runBatch(batchId: string) {
	const batch = await readBatch(batchId);
	if (!batch) return;
	batch.status = "running";
	await persist(batch);

	for (const job of batch.jobs) {
		// Failed jobs stay visible until the artist explicitly retries that one.
		if (job.status !== "queued") continue;
		job.status = "queued";
		job.progress = 0;
		job.message = "Queued locally";
		job.sourceError = undefined;
		await persist(batch);
		try {
			const mediaFiles = await Promise.all(
				batch.media.map(async (media) => {
					const filePath = path.join(batchDirectory(batch.id), "media", media.fileName);
					const data = await readFile(filePath);
					return {
						id: media.id,
						file: new NodeFile([data], media.fileName) as unknown as File,
					};
				}),
			);
			const sourceUrl = batch.jobSources[job.id];
			if (!sourceUrl) throw new Error("This batch job has no public source URL.");
			const render = await createRenderJob({
				manifest: batch.manifest,
				mediaFiles,
				footage: null,
				sourceUrl,
				origin: batch.origin,
			});
			const completed = await waitForRender({
				renderJobId: render.id,
				onUpdate: async (update) => {
					job.status = update.status;
					job.progress = update.progress;
					job.message = update.message;
					job.sourceError = update.sourceError;
					await persist(batch);
				},
			});
			if (completed.status !== "completed") {
				throw new Error(completed.error ?? "The local renderer failed this clip.");
			}
			const output = getRenderFile({ id: render.id, key: "output" });
			if (!output) throw new Error("The renderer produced no output file.");
			const outputDirectory = path.join(batchDirectory(batch.id), "outputs");
			await mkdir(outputDirectory, { recursive: true });
			const outputName = `${safeFileName(job.id)}.mp4`;
			await cp(output, path.join(outputDirectory, outputName));
			job.status = "completed";
			job.progress = 1;
			job.message = "Your video is ready";
			job.outputUrl = `/api/lyricslop/batches/${batch.id}/jobs/${job.id}/output`;
			await persist(batch);
		} catch (error) {
			job.status = "failed";
			job.sourceError = error instanceof Error ? error.message : "Batch render failed.";
			job.message = job.sourceError;
			await persist(batch);
		}
	}
	batch.status = batch.jobs.some((job) => job.status === "failed")
		? "completed_with_errors"
		: "completed";
	await persist(batch);
}

function enqueue(batchId: string) {
	const previous = runtime.__lyricslopBatchQueue ?? Promise.resolve();
	runtime.__lyricslopBatchQueue = previous.then(() => runBatch(batchId));
	void runtime.__lyricslopBatchQueue.catch(() => undefined);
}

async function ensureHydrated() {
	if (runtime.__lyricslopBatchHydration) return runtime.__lyricslopBatchHydration;
	runtime.__lyricslopBatchHydration = (async () => {
		await mkdir(ROOT, { recursive: true });
		for (const entry of await readdir(ROOT, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			const batch = await readBatch(entry.name);
			if (!batch || batch.status === "completed" || batch.status === "completed_with_errors") continue;
			for (const job of batch.jobs) {
				if (["downloading", "preparing", "rendering"].includes(job.status)) {
					job.status = "queued";
					job.message = "Recovered after local worker restart";
				}
			}
			await persist(batch);
			enqueue(batch.id);
		}
	})();
	return runtime.__lyricslopBatchHydration;
}

export async function createBatch({
	collectionId,
	templateId,
	manifest,
	mediaFiles,
	candidates,
	origin,
}: {
	collectionId: string;
	templateId: string;
	manifest: LyricslopTemplateManifest;
	mediaFiles: Array<{ id: string; file: File }>;
	candidates: ScoutCandidate[];
	origin: string;
}): Promise<CollectionBatch> {
	await ensureHydrated();
	const now = new Date().toISOString();
	const id = crypto.randomUUID();
	const jobs: CollectionBatchJob[] = candidates.map((candidate) => ({
		id: crypto.randomUUID(),
		batchId: id,
		candidateId: candidate.id,
		status: "queued",
		progress: 0,
		message: "Queued locally",
		attempts: 1,
	}));
	const batch: PersistedBatch = {
		id,
		collectionId,
		templateId,
		candidateIds: candidates.map((candidate) => candidate.id),
		rightsConfirmedAt: now,
		status: "queued",
		jobs,
		createdAt: now,
		updatedAt: now,
		manifest,
		media: [],
		jobSources: Object.fromEntries(jobs.map((job, index) => [job.id, candidates[index]!.sourceUrl])),
		origin,
	};
	const mediaDirectory = path.join(batchDirectory(id), "media");
	await mkdir(mediaDirectory, { recursive: true });
	for (const media of mediaFiles) {
		const fileName = `${safeFileName(media.id)}-${safeFileName(media.file.name)}`;
		await writeFile(path.join(mediaDirectory, fileName), Buffer.from(await media.file.arrayBuffer()));
		batch.media.push({ id: media.id, fileName });
	}
	await persist(batch);
	enqueue(id);
	return batch;
}

export async function getBatch(id: string): Promise<CollectionBatch | null> {
	await ensureHydrated();
	const batch = await readBatch(id);
	if (!batch) return null;
	const { manifest: _manifest, media: _media, jobSources: _jobSources, origin: _origin, ...summary } = batch;
	return summary;
}

export async function retryBatchJob({ batchId, jobId }: { batchId: string; jobId: string }) {
	await ensureHydrated();
	const batch = await readBatch(batchId);
	if (!batch) return null;
	const job = batch.jobs.find((candidate) => candidate.id === jobId);
	if (!job || job.status !== "failed") return null;
	job.status = "queued";
	job.progress = 0;
	job.message = "Retry queued locally";
	job.sourceError = undefined;
	job.attempts += 1;
	batch.status = "queued";
	await persist(batch);
	enqueue(batch.id);
	return getBatch(batchId);
}

export async function getBatchOutput({ batchId, jobId }: { batchId: string; jobId: string }) {
	const batch = await readBatch(batchId);
	const job = batch?.jobs.find((candidate) => candidate.id === jobId);
	if (!batch || !job || job.status !== "completed") return null;
	const file = path.join(batchDirectory(batch.id), "outputs", `${safeFileName(job.id)}.mp4`);
	try {
		return (await stat(file)).isFile() ? file : null;
	} catch {
		return null;
	}
}
