"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Check,
	ChevronLeft,
	CircleAlert,
	Clock3,
	Download,
	ExternalLink,
	LoaderCircle,
	Play,
	RefreshCw,
	Sparkles,
	ThumbsDown,
	ThumbsUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { storageService } from "@/services/storage/service";
import type { MediaAsset } from "@/media/types";
import {
	RIGHTS_CONFIRMATION,
	RIGHTS_SUPPORTING_TEXT,
	SCOUT_PLATFORMS,
	type CollectionBatch,
	type CodexScoutRequest,
	type LyricCollection,
	type ScoutCandidate,
	type ScoutPlatform,
	type ScoutPriority,
} from "./contracts";
import { getCollection, saveCollection } from "./storage";

const priorityLabels: Record<ScoutPriority, string> = {
	visual: "Visual taste",
	balanced: "Balanced",
	trend: "Trend-performance",
};

function score(value?: number) {
	return value === undefined ? "—" : `${Math.round(value)}%`;
}

function platformLabel(platform: ScoutPlatform) {
	return platform === "instagram" ? "Instagram Reels" : platform === "youtube" ? "YouTube Shorts" : "TikTok";
}

function formatStatus(value: string) {
	return value.replaceAll("_", " ");
}

function formatActivityTime(value: string) {
	return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(value));
}

export function CollectionWorkspace({ collectionId }: { collectionId: string }) {
	const [collection, setCollection] = useState<LyricCollection | null>(null);
	const [loading, setLoading] = useState(true);
	const [codexScout, setCodexScout] = useState<CodexScoutRequest | null>(null);
	const [referenceDraft, setReferenceDraft] = useState("");
	const [scouting, setScouting] = useState(false);
	const [rightsConfirmed, setRightsConfirmed] = useState(false);
	const [workingBatch, setWorkingBatch] = useState(false);

	useEffect(() => {
		void getCollection(collectionId).then((value) => {
			setCollection(value);
			setReferenceDraft(value?.brief.referenceUrls.join("\n") ?? "");
			setLoading(false);
		});
	}, [collectionId]);

	const commit = useCallback(async (next: LyricCollection) => {
		const saved = { ...next, updatedAt: new Date().toISOString() };
		setCollection(saved);
		await saveCollection(saved);
	}, []);

	const approved = useMemo(
		() => collection?.candidates.filter((candidate) => candidate.status === "approved") ?? [],
		[collection],
	);
	const activeBatch = collection?.batches.find((batch) => batch.status === "queued" || batch.status === "running") ?? null;

	useEffect(() => {
		if (!activeBatch || !collection) return;
		const timer = window.setInterval(async () => {
			const response = await fetch(`/api/lyricslop/batches/${activeBatch.id}`, { cache: "no-store" });
			if (!response.ok) return;
			const updated = (await response.json()) as CollectionBatch;
			await commit({ ...collection, batches: collection.batches.map((batch) => batch.id === updated.id ? updated : batch) });
		}, 900);
		return () => window.clearInterval(timer);
	}, [activeBatch, collection, commit]);

	useEffect(() => {
		const requestId = collection?.codexScoutRequestId;
		if (!requestId) return;
		const refresh = async () => {
			const response = await fetch(`/api/lyricslop/scout/requests/${requestId}`, { cache: "no-store" });
			if (response.ok) setCodexScout(await response.json() as CodexScoutRequest);
		};
		void refresh();
		const timer = window.setInterval(() => void refresh(), 1_500);
		return () => window.clearInterval(timer);
	}, [collection?.codexScoutRequestId]);

	if (loading) {
		return <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Loading collection…</main>;
	}
	if (collection === null) {
		return <main className="grid min-h-screen place-items-center bg-background text-center text-sm text-muted-foreground"><div><p>Collection not found in this browser.</p><Button asChild className="mt-4" variant="outline"><Link href="/collections">Back to collections</Link></Button></div></main>;
	}

	const updateBrief = (patch: Partial<LyricCollection["brief"]>) => {
		void commit({ ...collection, brief: { ...collection.brief, ...patch } });
	};
	const updateCandidate = (candidateId: string, patch: Partial<ScoutCandidate>) => {
		void commit({ ...collection, candidates: collection.candidates.map((candidate) => candidate.id === candidateId ? { ...candidate, ...patch } : candidate) });
	};
	const startCodexScout = async (requestId = codexScout?.id) => {
		if (!requestId) return;
		setScouting(true);
		try {
			const response = await fetch(`/api/lyricslop/scout/requests/${requestId}/start`, { method: "POST" });
			const payload: unknown = await response.json();
			if (!response.ok) throw new Error(typeof payload === "object" && payload && "note" in payload && typeof payload.note === "string" ? payload.note : typeof payload === "object" && payload && "error" in payload && typeof payload.error === "string" ? payload.error : "The local scout could not start.");
			setCodexScout(payload as CodexScoutRequest);
			toast.success("Local Monid scout completed. Review the shortlist.");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The local scout could not start.");
			const current = await fetch(`/api/lyricslop/scout/requests/${requestId}`, { cache: "no-store" });
			if (current.ok) setCodexScout(await current.json() as CodexScoutRequest);
		} finally {
			setScouting(false);
		}
	};
	const requestCodexScout = async () => {
		setScouting(true);
		try {
			const response = await fetch("/api/lyricslop/scout/requests", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ collectionId: collection.id, brief: collection.brief }),
			});
			const payload: unknown = await response.json();
			if (!response.ok || !payload || typeof payload !== "object" || !("id" in payload)) {
				throw new Error(typeof payload === "object" && payload && "error" in payload && typeof payload.error === "string" ? payload.error : "The local Codex scout could not start.");
			}
			const request = payload as CodexScoutRequest;
			setCodexScout(request);
			await commit({ ...collection, codexScoutRequestId: request.id });
			await startCodexScout(request.id);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The local Codex scout could not start.");
		} finally {
			setScouting(false);
		}
	};
	const applyCodexScout = async () => {
		if (!codexScout || codexScout.status !== "ready") return;
		await commit({ ...collection, candidates: codexScout.candidates });
		toast.success(`${codexScout.candidates.length} Codex recommendations are ready for your approval.`);
	};
	const startBatch = async () => {
		if (!rightsConfirmed || approved.length === 0) return;
		setWorkingBatch(true);
		try {
			const media = await Promise.all(
				collection.template.requiredMediaIds.map((id) => storageService.loadMediaAsset({ projectId: collection.template.projectId, id })),
			);
			const readyMedia = media.filter((asset): asset is MediaAsset => asset !== null);
			if (readyMedia.length !== collection.template.requiredMediaIds.length) {
				throw new Error("The original song file is missing from this browser project. Reconnect the template source in Studio first.");
			}
			const form = new FormData();
			form.set("collectionId", collection.id);
			form.set("templateId", collection.template.id);
			form.set("manifest", JSON.stringify(collection.template.manifest));
			form.set("candidates", JSON.stringify(approved));
			form.set("rightsConfirmed", "true");
			for (const asset of readyMedia) form.append(`template-media:${asset.id}`, asset.file, asset.file.name);
			const response = await fetch("/api/lyricslop/batches", { method: "POST", body: form });
			const payload: unknown = await response.json();
			if (!response.ok) throw new Error(typeof payload === "object" && payload && "error" in payload && typeof payload.error === "string" ? payload.error : "The local batch could not start.");
			const batch = payload as CollectionBatch;
			await commit({ ...collection, batches: [batch, ...collection.batches] });
			setRightsConfirmed(false);
			toast.success(`${approved.length} local render jobs queued.`);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The batch could not start.");
		} finally {
			setWorkingBatch(false);
		}
	};
	const retry = async (batchId: string, jobId: string) => {
		const response = await fetch(`/api/lyricslop/batches/${batchId}/jobs/${jobId}/retry`, { method: "POST" });
		if (!response.ok) return toast.error("Could not retry this job.");
		const batch = (await response.json()) as CollectionBatch;
		await commit({ ...collection, batches: collection.batches.map((candidate) => candidate.id === batch.id ? batch : candidate) });
	};

	return (
		<main className="min-h-screen bg-background text-foreground">
			<div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8">
				<header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5"><div><Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/collections"><ChevronLeft className="size-4" />Collections</Link></Button><h1 className="mt-2 text-2xl font-semibold">{collection.name}</h1><p className="mt-1 text-sm text-muted-foreground">{collection.template.manifest.template.name} is locked for every approved clip.</p></div><Button asChild variant="outline"><Link href={`/templates/${collection.template.id}/render`}>Render one clip</Link></Button></header>
					<div className="mt-5 space-y-6">
						<section className="rounded-xl border bg-card/40 p-4 sm:p-5">
							<div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">Collection brief</p><p className="mt-1 text-sm text-muted-foreground">Define the taste once, then keep every candidate and render inside this locked template.</p></div><span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{collection.brief.referenceUrls.length}/5 references</span></div>
							<div className="mt-4 grid gap-5 xl:grid-cols-2">
								<div className="grid content-start gap-4 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
									<div><label className="text-sm font-medium" htmlFor="collection-name">Collection</label><Input id="collection-name" className="mt-2" value={collection.name} onChange={(event) => void commit({ ...collection, name: event.target.value })} /><p className="mt-2 text-xs leading-4 text-muted-foreground">Locked template · {collection.template.manifest.template.name}</p></div>
									<div><label className="text-sm font-medium" htmlFor="collection-prompt">Creative direction</label><Textarea id="collection-prompt" className="mt-2 min-h-20 resize-y" value={collection.brief.prompt} onChange={(event) => updateBrief({ prompt: event.target.value })} placeholder="Mood, subject, camera energy, exclusions, intended audience…" /></div>
									<div className="sm:col-span-2"><div className="flex items-center justify-between gap-3"><label className="text-sm font-medium" htmlFor="collection-references">Reference links</label><span className="text-xs text-muted-foreground">One public video URL per line</span></div><Textarea id="collection-references" className="mt-2 min-h-20 resize-y" value={referenceDraft} onChange={(event) => { const draft = event.target.value; setReferenceDraft(draft); updateBrief({ referenceUrls: draft.split("\n").map((url) => url.trim()).filter(Boolean).slice(0, 5) }); }} placeholder="One public video URL per line" /></div>
								</div>
								<div className="grid content-start gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
									<div><p className="text-sm font-medium">Platforms</p><div className="mt-2 flex flex-wrap gap-2">{SCOUT_PLATFORMS.map((platform) => <label key={platform} className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-sm transition-colors hover:bg-muted/60"><Checkbox checked={collection.brief.platforms.includes(platform)} onCheckedChange={(checked) => updateBrief({ platforms: checked ? [...collection.brief.platforms, platform] : collection.brief.platforms.filter((candidate) => candidate !== platform) })} />{platformLabel(platform)}</label>)}</div></div>
									<div><label className="text-sm font-medium" htmlFor="scout-priority">Scout priority</label><select id="scout-priority" className="mt-2 h-10 w-full rounded-md border bg-background px-3 text-sm" value={collection.brief.priority} onChange={(event) => updateBrief({ priority: event.target.value as ScoutPriority })}>{(Object.keys(priorityLabels) as ScoutPriority[]).map((priority) => <option key={priority} value={priority}>{priorityLabels[priority]}</option>)}</select></div>
									<div className="sm:col-span-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-xs leading-5 text-muted-foreground"><span className="font-medium text-foreground"><Sparkles className="mr-1 inline size-3.5 text-primary" />Codex scout</span> uses Monid for public discovery; the artist still reviews every public source before any download.</div>
									{codexScout ? <section className="sm:col-span-2 rounded-lg border px-3 py-2.5" aria-live="polite"><div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">Scout activity</p><span className="text-xs text-muted-foreground">{formatActivityTime(codexScout.updatedAt)}</span></div><ol className="mt-2 grid gap-2 sm:grid-cols-2">{(codexScout.activity ?? [{ id: "legacy", stage: "queued", status: "pending", label: "Brief saved locally", detail: "Waiting for Codex. No external call has run yet.", createdAt: codexScout.createdAt }]).slice(-4).map((item) => <li key={item.id} className="flex gap-2 text-xs"><span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full ${item.status === "completed" ? "bg-emerald-500/15 text-emerald-500" : item.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-primary"}`}>{item.status === "completed" ? <Check className="size-3" /> : item.status === "failed" ? <CircleAlert className="size-3" /> : <Clock3 className="size-3" />}</span><span><span className="font-medium text-foreground">{item.label}</span>{item.detail ? <span className="mt-0.5 block leading-4 text-muted-foreground">{item.detail}</span> : null}</span></li>)}</ol></section> : null}
									{codexScout?.status === "awaiting_codex" ? <div className="sm:col-span-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm text-primary"><Clock3 className="mr-2 inline size-4" />Queued locally — start the local Monid scout when you are ready.</div> : null}
									{codexScout?.status === "running" ? <div className="sm:col-span-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm text-primary"><LoaderCircle className="mr-2 inline size-4 animate-spin" />Local Monid scout is running. Calls and completion appear above.</div> : null}
									{codexScout?.status === "failed" ? <div className="sm:col-span-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"><CircleAlert className="mr-2 inline size-4" />{codexScout.note ?? "Codex could not complete this scout."}</div> : null}
									{codexScout?.status === "ready" ? <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm"><div><p className="font-medium text-emerald-500">Codex returned {codexScout.candidates.length} recommendations.</p>{codexScout.note ? <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{codexScout.note}</p> : null}</div><Button size="sm" variant="outline" onClick={() => void applyCodexScout()}>Apply for review</Button></div> : null}
									<Button className="sm:col-span-2" onClick={() => void (codexScout?.status === "awaiting_codex" ? startCodexScout() : requestCodexScout())} disabled={scouting || codexScout?.status === "running" || collection.brief.platforms.length === 0 || collection.brief.referenceUrls.length < 2 || !collection.brief.prompt.trim()}>{scouting ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{scouting ? "Running local scout…" : codexScout?.status === "awaiting_codex" ? "Start local Monid scout" : codexScout ? "Start a new local scout" : "Start local Monid scout"}</Button>
								</div>
							</div>
						</section>

						<section>
						<div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">Agent shortlist</p><p className="mt-1 text-sm text-muted-foreground">Artist approval is always required before a clip is downloaded.</p></div><span className="rounded-md bg-muted px-2 py-1 text-sm">{approved.length} approved</span></div>
							{collection.candidates.length === 0 ? <div className="mt-5 grid min-h-96 place-items-center rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Add a brief and 2–5 references, then let the scout build a reviewable public shortlist.</div> : <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{collection.candidates.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} onStatus={(status) => updateCandidate(candidate.id, { status })} />)}</div>}
						{collection.candidates.length > 0 ? <section className="mt-6 rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-5"><div><h2 className="font-semibold">Render approved clips</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Each approved source creates one local, sequential MP4 render. Clip audio is stripped and short footage loops from the beginning.</p></div><span className="rounded-md bg-muted px-2 py-1 text-sm">{approved.length} clips</span></div><label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm"><Checkbox checked={rightsConfirmed} onCheckedChange={(checked) => setRightsConfirmed(checked === true)} /><span><span className="font-medium">Verantwortung für die ausgewählten Quellen</span><span className="mt-1 block text-muted-foreground">{RIGHTS_CONFIRMATION}</span><span className="mt-2 block text-xs text-muted-foreground">{RIGHTS_SUPPORTING_TEXT}</span></span></label><Button className="mt-4" onClick={() => void startBatch()} disabled={!rightsConfirmed || approved.length === 0 || workingBatch}>{workingBatch ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />} {approved.length} ausgewählte Clips herunterladen</Button></section> : null}
						{collection.batches.length > 0 ? <BatchHistory batches={collection.batches} onRetry={retry} /> : null}
					</section>
				</div>
			</div>
		</main>
	);
}

function CandidateCard({ candidate, onStatus }: { candidate: ScoutCandidate; onStatus: (status: ScoutCandidate["status"]) => void }) {
	return <article className="overflow-hidden rounded-xl border bg-card"><div className="relative aspect-[9/16] bg-black"><CandidatePreview candidate={candidate} /><span className="absolute left-3 top-3 rounded bg-background/90 px-2 py-1 text-xs font-medium">{platformLabel(candidate.platform)}</span></div><div className="p-4"><div className="flex justify-between gap-3"><a href={candidate.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 truncate text-sm font-medium hover:underline">Open source<ExternalLink className="size-3" /></a><span className="text-xs text-muted-foreground">{candidate.durationMs ? `${(candidate.durationMs / 1000).toFixed(0)}s` : "duration unknown"}</span></div><p className="mt-3 min-h-10 text-sm text-muted-foreground">{candidate.why ?? candidate.evidence[0]?.summary ?? "The scout has no written rationale for this source."}</p><div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs"><span className="rounded bg-muted px-1 py-1">Taste<br /><b>{score(candidate.scores.visualFit)}</b></span><span className="rounded bg-muted px-1 py-1">Trend<br /><b>{score(candidate.scores.trendContext)}</b></span><span className="rounded bg-muted px-1 py-1">Quality<br /><b>{score(candidate.scores.technicalQuality)}</b></span></div><details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Why?</summary><ul className="mt-2 space-y-1">{candidate.evidence.map((evidence, index) => <li key={`${evidence.kind}-${index}`}>• {evidence.summary}</li>)}</ul></details><div className="mt-4 grid grid-cols-2 gap-2"><Button variant={candidate.status === "approved" ? "default" : "outline"} size="sm" onClick={() => onStatus("approved")}><ThumbsUp className="size-3" />Approve</Button><Button variant={candidate.status === "rejected" ? "destructive" : "outline"} size="sm" onClick={() => onStatus("rejected")}><ThumbsDown className="size-3" />Reject</Button></div></div></article>;
}

function CandidatePreview({ candidate }: { candidate: ScoutCandidate }) {
	const [failed, setFailed] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);
	const startPreview = useCallback(() => {
		const video = videoRef.current;
		if (!video) return;
		video.muted = true;
		void video.play().catch(() => {
			// Some public CDNs or background-tab policies can still deny autoplay.
			// The next canplay/loadeddata event retries without surfacing a broken card.
		});
	}, []);

	useEffect(() => {
		setFailed(false);
		startPreview();
	}, [candidate.previewUrl, startPreview]);

	if (candidate.platform === "youtube") {
		const videoId = new URL(candidate.sourceUrl).pathname.split("/shorts/")[1]?.split("/")[0];
		if (videoId) return <iframe className="size-full border-0" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=1&loop=1&playlist=${encodeURIComponent(videoId)}&controls=0&playsinline=1&rel=0`} title="YouTube Short preview" allow="autoplay; encrypted-media" loading="lazy" />;
	}
	if (candidate.previewUrl && !failed) return <video ref={videoRef} className="size-full object-cover" src={candidate.previewUrl} poster={candidate.posterUrl} autoPlay loop muted playsInline preload="auto" onCanPlay={startPreview} onLoadedData={startPreview} onError={() => setFailed(true)} />;
	if (candidate.posterUrl) return <img className="size-full object-cover" src={candidate.posterUrl} alt="Scout candidate preview" />;
	return <div className="grid size-full place-items-center p-5 text-center text-sm text-muted-foreground">Preview unavailable. Open the public source to review this clip.</div>;
}

function BatchHistory({ batches, onRetry }: { batches: CollectionBatch[]; onRetry: (batchId: string, jobId: string) => void }) {
	return <section className="mt-6"><p className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">Local batch history</p><div className="mt-3 space-y-3">{batches.map((batch) => <article key={batch.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium">{batch.jobs.length} clips · {formatStatus(batch.status)}</p><p className="text-xs text-muted-foreground">{new Date(batch.createdAt).toLocaleString()}</p></div><span className="text-sm text-muted-foreground">{batch.jobs.filter((job) => job.status === "completed").length}/{batch.jobs.length} complete</span></div><div className="mt-3 space-y-2">{batch.jobs.map((job) => <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2 text-sm"><span className="capitalize">{formatStatus(job.status)} · {job.message}</span><span className="flex items-center gap-2">{job.status === "completed" && job.outputUrl ? <Button asChild size="sm" variant="outline"><a href={job.outputUrl}><Play className="size-3" />MP4</a></Button> : null}{job.status === "failed" ? <Button size="sm" variant="outline" onClick={() => onRetry(batch.id, job.id)}><RefreshCw className="size-3" />Retry</Button> : null}{job.status === "completed" ? <Check className="size-4 text-emerald-500" /> : null}</span></div>)}</div></article>)}</div></section>;
}
