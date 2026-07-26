"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
	ArrowLeft,
	Check,
	Clapperboard,
	Download,
	Film,
	Link2,
	LoaderCircle,
	Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { storageService } from "@/services/storage/service";
import type { MediaAsset } from "@/media/types";
import { getTemplateCompatibilityIssues } from "./compatibility";
import {
	isRenderJobSummary,
	type LockedTemplateRecord,
	type RenderJobSummary,
} from "./contracts";

type SourceMode = "upload" | "link";

function formatSeconds(seconds: number) {
	const rounded = Math.max(0, Math.round(seconds));
	return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

function getErrorMessage(value: unknown): string | null {
	if (typeof value !== "object" || value === null || !("error" in value)) {
		return null;
	}
	return typeof value.error === "string" ? value.error : null;
}

export function RenderWorkspace({
	template,
}: {
	template: LockedTemplateRecord;
}) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [sourceMode, setSourceMode] = useState<SourceMode>("upload");
	const [footage, setFootage] = useState<File | null>(null);
	const [sourceUrl, setSourceUrl] = useState("");
	const [templateMedia, setTemplateMedia] = useState<MediaAsset[]>([]);
	const [isLoadingMedia, setIsLoadingMedia] = useState(true);
	const [job, setJob] = useState<RenderJobSummary | null>(null);
	const [error, setError] = useState<string | null>(null);
	const issues = getTemplateCompatibilityIssues({
		manifest: template.manifest,
	});
	const project = template.manifest.project;
	const duration = project.metadata.duration / 120_000;

	useEffect(() => {
		let mounted = true;
		void Promise.all(
			template.requiredMediaIds.map((id) =>
				storageService.loadMediaAsset({ projectId: template.projectId, id }),
			),
		).then((assets) => {
			if (!mounted) return;
			setTemplateMedia(
				assets.filter((asset): asset is MediaAsset => asset !== null),
			);
			setIsLoadingMedia(false);
		});
		return () => {
			mounted = false;
		};
	}, [template.projectId, template.requiredMediaIds]);

	useEffect(() => {
		if (!job || job.status === "completed" || job.status === "failed") return;
		const interval = window.setInterval(async () => {
			const response = await fetch(`/api/lyricslop/render/${job.id}`, {
				cache: "no-store",
			});
			if (!response.ok) return;
			const payload: unknown = await response.json();
			if (isRenderJobSummary(payload)) setJob(payload);
		}, 900);
		return () => window.clearInterval(interval);
	}, [job]);

	const startRender = async () => {
		setError(null);
		if (issues.length > 0) {
			setError(issues[0]);
			return;
		}
		if (templateMedia.length !== template.requiredMediaIds.length) {
			setError("The original song file is missing from this browser project.");
			return;
		}
		if (sourceMode === "upload" && !footage) {
			setError("Choose a video file first.");
			return;
		}
		if (sourceMode === "link" && !sourceUrl.trim()) {
			setError("Paste a public video link first.");
			return;
		}
		const body = new FormData();
		body.set("manifest", JSON.stringify(template.manifest));
		for (const asset of templateMedia) {
			body.append(`template-media:${asset.id}`, asset.file, asset.file.name);
		}
		if (sourceMode === "upload" && footage) {
			body.set("footage", footage, footage.name);
		} else {
			body.set("sourceUrl", sourceUrl.trim());
		}
		const response = await fetch("/api/lyricslop/render", {
			method: "POST",
			body,
		});
		const payload: unknown = await response.json();
		if (!response.ok) {
			setError(getErrorMessage(payload) ?? "Could not start render.");
			return;
		}
		if (!isRenderJobSummary(payload)) {
			setError("The local renderer returned an invalid job.");
			return;
		}
		setJob(payload);
	};

	const isWorking =
		job && job.status !== "completed" && job.status !== "failed";
	const selectFootage = (file: File | null | undefined) => {
		if (!file) return;
		if (!file.type.startsWith("video/")) {
			setError("Choose a video file (MP4, MOV or WebM).");
			return;
		}
		setError(null);
		setFootage(file);
	};
	return (
		<main className="min-h-screen bg-[#08090b] text-foreground">
			<div className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-7 sm:px-10">
				<header className="flex items-center justify-between border-b border-white/10 pb-5">
					<div className="flex items-center gap-3">
						<div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
							<Clapperboard className="size-5" />
						</div>
						<div>
							<p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
								Lyricslop render
							</p>
							<h1 className="font-semibold tracking-tight">
								{template.manifest.template.name}
							</h1>
						</div>
					</div>
					<Button asChild variant="ghost" className="gap-2">
						<Link href={`/editor/${template.projectId}`}>
							<ArrowLeft className="size-4" />
							Back to Studio
						</Link>
					</Button>
				</header>

				<section className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1fr_0.9fr]">
					<div className="space-y-7">
						<div className="space-y-3">
							<p className="text-sm text-primary">Template is locked</p>
							<h2 className="max-w-xl text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
								Drop in the footage. Keep everything else exactly as authored.
							</h2>
							<p className="max-w-lg text-muted-foreground">
								{project.settings.canvasSize.width}×
								{project.settings.canvasSize.height} · {formatSeconds(duration)}{" "}
								· Song, cuts and lyric timing are fixed.
							</p>
						</div>

						{issues.length > 0 ? (
							<div className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm">
								<p className="font-medium">This template cannot render yet</p>
								<ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
									{issues.map((issue) => (
										<li key={issue}>{issue}</li>
									))}
								</ul>
							</div>
						) : null}

						<div className="grid grid-cols-2 rounded-xl border bg-muted/30 p-1">
							<Button
								variant={sourceMode === "upload" ? "secondary" : "ghost"}
								onClick={() => setSourceMode("upload")}
								className="gap-2"
							>
								<Upload className="size-4" /> Upload video
							</Button>
							<Button
								variant={sourceMode === "link" ? "secondary" : "ghost"}
								onClick={() => setSourceMode("link")}
								className="gap-2"
							>
								<Link2 className="size-4" /> Use a link
							</Button>
						</div>

						{sourceMode === "upload" ? (
							<button
								type="button"
								onClick={() => fileInputRef.current?.click()}
								onDragOver={(event) => event.preventDefault()}
								onDrop={(event) => {
									event.preventDefault();
									selectFootage(event.dataTransfer.files[0]);
								}}
								className="flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 text-center transition-colors hover:border-primary hover:bg-primary/5"
							>
								<div className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
									<Film className="size-5" />
								</div>
								<div>
									<p className="font-medium">
										{footage ? footage.name : "Choose stock footage"}
									</p>
									<p className="mt-1 text-sm text-muted-foreground">
										MP4, MOV or WebM · source audio is removed · short clips
										loop automatically
									</p>
								</div>
								<input
									ref={fileInputRef}
									type="file"
									accept="video/*"
									className="hidden"
									onChange={(event) => selectFootage(event.target.files?.[0])}
								/>
							</button>
						) : (
							<div className="rounded-xl border bg-card p-5">
								<label className="text-sm font-medium" htmlFor="footage-link">
									Public video link
								</label>
								<Input
									id="footage-link"
									className="mt-3"
									placeholder="Paste TikTok, YouTube, Instagram or any Yoinks-supported link"
									value={sourceUrl}
									onChange={(event) => setSourceUrl(event.target.value)}
								/>
								<p className="mt-3 text-xs leading-5 text-muted-foreground">
									Lyricslop downloads public sources locally with Yoinks. Their
									audio is removed before render. Private and login-protected
									links cannot be rendered.
								</p>
							</div>
						)}

						{error ? <p className="text-sm text-destructive">{error}</p> : null}
						<Button
							size="lg"
							className="w-full gap-2"
							onClick={startRender}
							disabled={
								Boolean(isWorking) || isLoadingMedia || issues.length > 0
							}
						>
							{isWorking ? (
								<LoaderCircle className="size-4 animate-spin" />
							) : (
								<Clapperboard className="size-4" />
							)}
							{isWorking ? "Creating video" : "Create video"}
						</Button>
						<p className="text-center text-xs text-muted-foreground">
							{isLoadingMedia
								? "Checking the original song source…"
								: "Everything stays on this Mac."}
						</p>
					</div>

					<aside className="rounded-2xl border bg-card/60 p-5 shadow-2xl shadow-black/20">
						<div className="aspect-[9/16] overflow-hidden rounded-xl border bg-black">
							{job?.status === "completed" && job.outputUrl ? (
								<video
									className="size-full object-cover"
									controls
									src={job.outputUrl}
								>
									<track kind="captions" />
								</video>
							) : (
								<div className="flex size-full flex-col items-center justify-center gap-3 text-center text-muted-foreground">
									<Film className="size-8" />
									<p className="max-w-48 text-sm">
										Your final vertical render will appear here.
									</p>
								</div>
							)}
						</div>
						<div className="mt-5 space-y-3">
							{job ? (
								<>
									<div className="flex items-center justify-between text-sm">
										<span className="text-muted-foreground">{job.message}</span>
										<span>{Math.round(job.progress * 100)}%</span>
									</div>
									<Progress value={job.progress * 100} />
									{job.footageDurationSeconds ? (
										<p className="text-xs text-muted-foreground">
											{job.loopCount && job.loopCount > 1
												? `Source is ${formatSeconds(job.footageDurationSeconds)} and will loop ${job.loopCount}×.`
												: `First ${formatSeconds(duration)} of the source will be used.`}
										</p>
									) : null}
								</>
							) : (
								<p className="text-sm text-muted-foreground">
									Choose a source, then create a single MP4 render.
								</p>
							)}
							{job?.status === "completed" && job.outputUrl ? (
								<Button asChild className="w-full gap-2">
									<a href={`${job.outputUrl}?download=1`}>
										<Download className="size-4" />
										Download MP4
									</a>
								</Button>
							) : null}
							{job?.status === "completed" ? (
								<div className="flex items-center gap-2 text-sm text-emerald-500">
									<Check className="size-4" />
									Ready to post
								</div>
							) : null}
						</div>
					</aside>
				</section>
			</div>
		</main>
	);
}
