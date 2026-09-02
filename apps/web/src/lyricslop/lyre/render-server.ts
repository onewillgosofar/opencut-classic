/**
 * Lyre Render Server
 * 
 * Server-side rendering for Lyre lyric documents.
 * Simplified from the OpenCut render server.
 */

import "server-only";

import { spawn } from "node:child_process";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { LyricDocument, LyreRenderProps } from "./contracts";
import { toRenderProps } from "./contracts";

type RenderJobStatus =
	| "queued"
	| "downloading"
	| "preparing"
	| "rendering"
	| "completed"
	| "failed";

export interface LyreRenderJob {
	id: string;
	status: RenderJobStatus;
	progress: number;
	message: string;
	footageDurationSeconds?: number;
	loopCount?: number;
	outputUrl?: string;
	error?: string;
}

type RenderJobInternal = LyreRenderJob & {
	directory: string;
	files: Map<string, string>;
	document: LyricDocument;
	origin: string;
};

type RenderRuntime = {
	jobs: Map<string, RenderJobInternal>;
	remotionBundle: Promise<string> | null;
	yoinksQueue: Promise<void>;
};

const runtime = globalThis as typeof globalThis & {
	__lyreRenderRuntime?: RenderRuntime;
};

const renderRuntime: RenderRuntime = (runtime.__lyreRenderRuntime ??= {
	jobs: new Map<string, RenderJobInternal>(),
	remotionBundle: null,
	yoinksQueue: Promise.resolve(),
});

function run({
	command,
	args,
}: {
	command: string;
	args: string[];
}): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { shell: false });
		let output = "";
		child.stdout.on("data", (chunk) => {
			output += String(chunk);
		});
		child.stderr.on("data", (chunk) => {
			output += String(chunk);
		});
		child.once("error", reject);
		child.once("close", (code) => {
			if (code === 0) resolve(output);
			else
				reject(
					new Error(output.trim() || `${command} exited with code ${code}`),
				);
		});
	});
}

async function probeDuration({ file }: { file: string }): Promise<number> {
	const output = await run({
		command: "ffprobe",
		args: [
			"-v",
			"error",
			"-show_entries",
			"format=duration",
			"-of",
			"default=noprint_wrappers=1:nokey=1",
			file,
		],
	});
	const duration = Number.parseFloat(output.trim());
	if (!Number.isFinite(duration) || duration <= 0) {
		throw new Error("Could not read the selected video duration.");
	}
	return duration;
}

async function bundleRemotion(): Promise<string> {
	const entryPoint = path.join(
		process.cwd(),
		"src/lyricslop/lyre/remotion-index.ts",
	);
	if (process.env.NODE_ENV !== "production") {
		return bundle({ entryPoint });
	}
	renderRuntime.remotionBundle ??= bundle({ entryPoint });
	return renderRuntime.remotionBundle;
}

async function stripFootageAudio({
	file,
	directory,
}: {
	file: string;
	directory: string;
}): Promise<string> {
	const extension = path.extname(file) || ".mp4";
	const output = path.join(directory, `footage-silent${extension}`);
	await run({
		command: "ffmpeg",
		args: ["-y", "-i", file, "-map", "0:v:0", "-c:v", "copy", "-an", output],
	});
	return output;
}

async function withYoinksLock<T>(action: () => Promise<T>): Promise<T> {
	const previous = renderRuntime.yoinksQueue;
	let release: () => void = () => undefined;
	renderRuntime.yoinksQueue = new Promise<void>((resolve) => {
		release = resolve;
	});
	await previous;
	try {
		return await action();
	} finally {
		release();
	}
}

async function downloadWithYoinks({
	url,
	directory,
}: {
	url: string;
	directory: string;
}) {
	const ytdlp = path.join(process.env.HOME ?? "", ".yoinks", "bin", "yt-dlp");
	try {
		await stat(ytdlp);
	} catch {
		throw new Error(
			"Yoinks' local downloader is not ready. Run `yoinks --help` once, then try again.",
		);
	}
	
	const output = await run({
		command: ytdlp,
		args: [
			"--no-playlist",
			"--no-warnings",
			"--no-progress",
			"--no-simulate",
			"-f",
			"bv*+ba/b",
			"--merge-output-format",
			"mp4",
			"--print",
			"after_move:filepath",
			"-o",
			path.join(directory, "footage.%(ext)s"),
			url,
		],
	});
	
	const file = output
		.split(/\r?\n/)
		.map((line) => line.trim())
		.reverse()
		.find((line) => path.isAbsolute(line));
		
	if (!file)
		throw new Error("Yoinks did not produce a downloadable video file.");
		
	const downloaded = await stat(file);
	if (!downloaded.isFile()) {
		throw new Error("Yoinks did not produce a valid video file.");
	}
	return file;
}

async function runRender({ job }: { job: RenderJobInternal }) {
	try {
		job.status = "preparing";
		job.progress = 0.1;
		job.message = "Preparing render";
		
		const sourceFootage = job.files.get("footage");
		if (!sourceFootage)
			throw new Error("No footage file is available for this job.");
			
		const footageFile = await stripFootageAudio({
			file: sourceFootage,
			directory: job.directory,
		});
		job.files.set("footage", footageFile);
		
		const footageDurationSeconds = await probeDuration({ file: footageFile });
		const templateDurationSeconds = job.document.song.durationMs / 1000;
		
		job.footageDurationSeconds = footageDurationSeconds;
		job.loopCount = Math.max(
			1,
			Math.ceil(templateDurationSeconds / footageDurationSeconds),
		);
		
		job.status = "rendering";
		job.progress = 0.2;
		job.message = `Rendering ${job.loopCount} footage loop${job.loopCount === 1 ? "" : "s"}`;
		
		const baseProps = toRenderProps(job.document);
		const footageDurationInFrames = Math.max(
			1,
			Math.floor(footageDurationSeconds * job.document.fps),
		);
		
		const props: LyreRenderProps & {
			footageDurationInFrames: number;
			audioTrimBeforeInFrames: number;
		} = {
			...baseProps,
			videoUrl: `${job.origin}/api/lyre/render/${job.id}/asset/footage`,
			footageDurationInFrames,
			audioTrimBeforeInFrames: 0,
		};
		
		const serveUrl = await bundleRemotion();
		const composition = await selectComposition({
			serveUrl,
			id: "lyre-render",
			inputProps: props,
		});
		
		const output = path.join(job.directory, "lyre-render.mp4");
		await renderMedia({
			serveUrl,
			composition,
			codec: "h264",
			inputProps: props,
			outputLocation: output,
			overwrite: true,
			onProgress: ({ progress }) => {
				job.progress = 0.2 + progress * 0.8;
				job.message = `Rendering ${Math.round(progress * 100)}%`;
			},
		});
		
		job.files.set("output", output);
		job.status = "completed";
		job.progress = 1;
		job.message = "Your video is ready";
		job.outputUrl = `/api/lyre/render/${job.id}/output`;
		
	} catch (error) {
		job.status = "failed";
		job.error = error instanceof Error ? error.message : "Render failed.";
		job.message = job.error;
	}
}

export async function createRenderJob({
	document,
	audioFile,
	footageFile,
	footageUrl,
	origin,
}: {
	document: LyricDocument;
	audioFile: File;
	footageFile: File | null;
	footageUrl: string | null;
	origin: string;
}): Promise<LyreRenderJob> {
	const id = crypto.randomUUID();
	const directory = await mkdtemp(path.join(tmpdir(), "lyre-render-"));
	
	const job: RenderJobInternal = {
		id,
		status: "queued",
		progress: 0,
		message: "Queued locally",
		directory,
		files: new Map(),
		document,
		origin,
	};
	
	// Save audio file
	const audioTarget = path.join(
		directory,
		`audio-${audioFile.name}`,
	);
	await writeFile(audioTarget, Buffer.from(await audioFile.arrayBuffer()));
	job.files.set("audio", audioTarget);
	
	// Handle footage
	if (footageFile) {
		const target = path.join(
			directory,
			`footage${path.extname(footageFile.name) || ".mp4"}`,
		);
		await writeFile(target, Buffer.from(await footageFile.arrayBuffer()));
		job.files.set("footage", target);
	} else if (footageUrl) {
		job.status = "downloading";
		job.message = "Downloading footage with Yoinks";
		renderRuntime.jobs.set(id, job);
		
		void withYoinksLock(async () => {
			try {
				job.files.set(
					"footage",
					await downloadWithYoinks({ url: footageUrl, directory }),
				);
				await runRender({ job });
			} catch (error) {
				job.status = "failed";
				job.error =
					error instanceof Error ? error.message : "Footage download failed.";
				job.message = job.error;
			}
		});
		
		return getRenderJob({ id })!;
	} else {
		throw new Error("Add a video file or a public video link.");
	}
	
	renderRuntime.jobs.set(id, job);
	void runRender({ job });
	return getRenderJob({ id })!;
}

export function getRenderJob({ id }: { id: string }): LyreRenderJob | null {
	const job = renderRuntime.jobs.get(id);
	if (!job) return null;
	
	const {
		directory: _directory,
		files: _files,
		document: _document,
		origin: _origin,
		...summary
	} = job;
	
	return summary;
}

export function getRenderFile({
	id,
	key,
}: {
	id: string;
	key: "output" | "footage" | "audio";
}): string | null {
	const job = renderRuntime.jobs.get(id);
	if (!job) return null;
	return job.files.get(key) ?? null;
}
