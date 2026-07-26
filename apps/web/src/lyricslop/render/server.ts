import "server-only";

import { spawn } from "node:child_process";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { LyricslopTemplateManifest } from "@/lyricslop/template/contracts";
import type {
	RemotionRenderProps,
	RenderJobSummary,
	RenderLyricCue,
} from "./contracts";

const TICKS_PER_SECOND = 120_000;

type RenderJob = RenderJobSummary & {
	directory: string;
	files: Map<string, string>;
	manifest: LyricslopTemplateManifest;
	origin: string;
};

type RenderRuntime = {
	jobs: Map<string, RenderJob>;
	remotionBundle: Promise<string> | null;
	yoinksQueue: Promise<void>;
};

const runtime = globalThis as typeof globalThis & {
	__lyricslopRenderRuntime?: RenderRuntime;
};
const renderRuntime: RenderRuntime = (runtime.__lyricslopRenderRuntime ??= {
	jobs: new Map<string, RenderJob>(),
	remotionBundle: null,
	yoinksQueue: Promise.resolve(),
});

function toSeconds(value: number): number {
	return value / TICKS_PER_SECOND;
}

function safeFileName(value: string): string {
	return value.replaceAll(/[^a-z0-9._-]/gi, "-");
}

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
		"src/lyricslop/remotion/index.ts",
	);
	if (process.env.NODE_ENV !== "production") {
		return bundle({ entryPoint });
	}
	renderRuntime.remotionBundle ??= bundle({ entryPoint });
	return renderRuntime.remotionBundle;
}

function getSongAudio({
	manifest,
	files,
}: {
	manifest: LyricslopTemplateManifest;
	files: Map<string, string>;
}): { file: string; trimBeforeSeconds: number } {
	for (const scene of manifest.project.scenes) {
		for (const track of scene.tracks.audio) {
			for (const element of track.elements) {
				if (element.lyricslop?.role !== "audio") continue;
				if (element.sourceType !== "upload") {
					throw new Error(
						"This template's song source needs to be reconnected.",
					);
				}
				const file = files.get(`media-${element.mediaId}`);
				if (!file) {
					throw new Error(
						"The song file is missing from this browser project.",
					);
				}
				return { file, trimBeforeSeconds: toSeconds(element.trimStart) };
			}
		}
	}
	throw new Error("This template has no linked Lyricslop song audio.");
}

function formatText({
	text,
	formatting,
	showPunctuation,
}: {
	text: string;
	formatting: "normal" | "lowercase" | "uppercase";
	showPunctuation: boolean;
}): string {
	const withoutPunctuation = showPunctuation
		? text
		: text.replace(/[.,!?;:()[\]{}"'…]/g, "");
	if (formatting === "lowercase") return withoutPunctuation.toLowerCase();
	if (formatting === "uppercase") return withoutPunctuation.toUpperCase();
	return withoutPunctuation;
}

function getLyrics({
	manifest,
}: {
	manifest: LyricslopTemplateManifest;
}): RenderLyricCue[] {
	const words = manifest.project.scenes.flatMap((scene) =>
		scene.tracks.overlay.flatMap((track) =>
			track.type === "text"
				? track.elements
						.filter((element) => element.lyricslop?.role === "cue")
						.map((element) => ({ element, meta: element.lyricslop! }))
				: [],
		),
	);
	const grouped = new Map<string, typeof words>();
	for (const word of words) {
		const mode = word.meta.display?.mode ?? "words";
		const key =
			mode === "line"
				? `${word.meta.instanceId}:${word.meta.lineId ?? word.element.id}`
				: `${word.meta.instanceId}:words`;
		grouped.set(key, [...(grouped.get(key) ?? []), word]);
	}

	const cues: RenderLyricCue[] = [];
	for (const group of grouped.values()) {
		const sorted = [...group].sort(
			(left, right) => left.element.startTime - right.element.startTime,
		);
		const wordsPerDisplay =
			sorted[0]?.meta.display?.mode === "line"
				? sorted.length
				: Math.max(1, sorted[0]?.meta.display?.wordsPerDisplay ?? 1);
		for (let index = 0; index < sorted.length; index += wordsPerDisplay) {
			const chunk = sorted.slice(index, index + wordsPerDisplay);
			const first = chunk[0];
			const last = chunk.at(-1);
			if (!first || !last) continue;
			const params = first.element.params as Record<string, unknown>;
			const formatting = first.meta.formatting ?? "normal";
			cues.push({
				text: formatText({
					text: chunk
						.map((item) =>
							String(
								(item.element.params as Record<string, unknown>).content ??
									item.element.name,
							),
						)
						.join(" "),
					formatting,
					showPunctuation: first.meta.showPunctuation ?? true,
				}),
				startInSeconds: toSeconds(first.element.startTime),
				endInSeconds: toSeconds(last.element.startTime + last.element.duration),
				fontFamily: String(params.fontFamily ?? "TikTok Sans"),
				fontSize: Number(params.fontSize ?? 2),
				fontWeight: String(params.fontWeight ?? "bold"),
				color: String(params.color ?? "#ffffff"),
				outlineColor: String(params.outlineColor ?? "#000000"),
				outlineWidth: Number(params.outlineWidth ?? 1),
				positionX: Number(params["transform.positionX"] ?? 0),
				positionY: Number(params["transform.positionY"] ?? 0),
				scaleX: Number(params["transform.scaleX"] ?? 1),
				scaleY: Number(params["transform.scaleY"] ?? 1),
				rotate: Number(params["transform.rotate"] ?? 0),
				opacity: Number(params.opacity ?? 1),
			});
		}
	}
	return cues.sort((left, right) => left.startInSeconds - right.startInSeconds);
}

function getTemplateDurationSeconds({
	manifest,
	lyrics,
}: {
	manifest: LyricslopTemplateManifest;
	lyrics: RenderLyricCue[];
}): number {
	let duration = lyrics.reduce(
		(max, cue) => Math.max(max, cue.endInSeconds),
		0,
	);
	for (const scene of manifest.project.scenes) {
		for (const track of scene.tracks.audio) {
			for (const element of track.elements) {
				if (element.lyricslop?.role === "audio") {
					duration = Math.max(
						duration,
						toSeconds(element.startTime + element.duration),
					);
				}
			}
		}
	}
	return Math.max(0.1, duration);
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
	// Yoinks itself is an interactive Ink interface. Its bundled yt-dlp binary
	// is the actual downloader and can run safely without a TTY or shell.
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

async function runRender({ job }: { job: RenderJob }) {
	try {
		job.status = "preparing";
		job.progress = 0.1;
		job.message = "Preparing your locked template";
		const sourceFootage = job.files.get("footage");
		if (!sourceFootage)
			throw new Error("No footage file is available for this job.");
		const footageFile = await stripFootageAudio({
			file: sourceFootage,
			directory: job.directory,
		});
		job.files.set("footage", footageFile);
		const footageDurationSeconds = await probeDuration({ file: footageFile });
		const lyrics = getLyrics({ manifest: job.manifest });
		const templateDurationSeconds = getTemplateDurationSeconds({
			manifest: job.manifest,
			lyrics,
		});
		const { file: songFile, trimBeforeSeconds } = getSongAudio({
			manifest: job.manifest,
			files: job.files,
		});
		job.files.set("song", songFile);
		const canvas = job.manifest.project.settings.canvasSize;
		const rate = job.manifest.project.settings.fps;
		const fps = rate.numerator / rate.denominator;
		const durationInFrames = Math.ceil(templateDurationSeconds * fps);
		const footageDurationInFrames = Math.max(
			1,
			Math.floor(footageDurationSeconds * fps),
		);
		job.footageDurationSeconds = footageDurationSeconds;
		job.loopCount = Math.max(
			1,
			Math.ceil(templateDurationSeconds / footageDurationSeconds),
		);
		job.status = "rendering";
		job.progress = 0.2;
		job.message = `Rendering ${job.loopCount} footage loop${job.loopCount === 1 ? "" : "s"}`;

		const props: RemotionRenderProps & {
			footageDurationInFrames: number;
			audioTrimBeforeInFrames: number;
		} = {
			width: canvas.width,
			height: canvas.height,
			fps,
			durationInFrames,
			videoUrl: `${job.origin}/api/lyricslop/render/${job.id}/asset/footage`,
			audioUrl: `${job.origin}/api/lyricslop/render/${job.id}/asset/song`,
			lyrics,
			footageDurationInFrames,
			audioTrimBeforeInFrames: Math.round(trimBeforeSeconds * fps),
		};
		const serveUrl = await bundleRemotion();
		const composition = await selectComposition({
			serveUrl,
			id: "lyricslop-render",
			inputProps: props,
		});
		const output = path.join(job.directory, "lyricslop-render.mp4");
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
		job.outputUrl = `/api/lyricslop/render/${job.id}/output`;
	} catch (error) {
		job.status = "failed";
		job.error = error instanceof Error ? error.message : "Render failed.";
		job.message = job.error;
	}
}

export async function createRenderJob({
	manifest,
	mediaFiles,
	footage,
	sourceUrl,
	origin,
}: {
	manifest: LyricslopTemplateManifest;
	mediaFiles: Array<{ id: string; file: File }>;
	footage: File | null;
	sourceUrl: string | null;
	origin: string;
}): Promise<RenderJobSummary> {
	const id = crypto.randomUUID();
	const directory = await mkdtemp(path.join(tmpdir(), "lyricslop-render-"));
	const job: RenderJob = {
		id,
		status: "queued",
		progress: 0,
		message: "Queued locally",
		directory,
		files: new Map(),
		manifest,
		origin,
	};
	for (const media of mediaFiles) {
		const target = path.join(
			directory,
			`media-${safeFileName(media.id)}-${safeFileName(media.file.name)}`,
		);
		await writeFile(target, Buffer.from(await media.file.arrayBuffer()));
		job.files.set(`media-${media.id}`, target);
	}
	if (footage) {
		const target = path.join(
			directory,
			`footage${path.extname(footage.name) || ".mp4"}`,
		);
		await writeFile(target, Buffer.from(await footage.arrayBuffer()));
		job.files.set("footage", target);
	} else if (sourceUrl) {
		job.status = "downloading";
		job.message = "Downloading footage with Yoinks";
		renderRuntime.jobs.set(id, job);
		void withYoinksLock(async () => {
			try {
				job.files.set(
					"footage",
					await downloadWithYoinks({ url: sourceUrl, directory }),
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

export function getRenderJob({ id }: { id: string }): RenderJobSummary | null {
	const job = renderRuntime.jobs.get(id);
	if (!job) return null;
	const {
		directory: _directory,
		files: _files,
		manifest: _manifest,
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
	key: "output" | "footage" | "song";
}): string | null {
	const job = renderRuntime.jobs.get(id);
	if (!job) return null;
	if (key === "song") {
		try {
			return getSongAudio({ manifest: job.manifest, files: job.files }).file;
		} catch {
			return null;
		}
	}
	return job.files.get(key) ?? null;
}
