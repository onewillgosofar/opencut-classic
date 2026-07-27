import { NextResponse } from "next/server";
import { createBatch } from "@/lyricslop/collections/batch-server";
import type { ScoutCandidate } from "@/lyricslop/collections/contracts";
import { isLyricslopTemplateManifest } from "@/lyricslop/render/contracts";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isFile(value: FormDataEntryValue | null): value is File {
	return value instanceof File && value.size > 0;
}

function isCandidate(value: unknown): value is ScoutCandidate {
	if (!value || typeof value !== "object") return false;
	const candidate = value as Partial<ScoutCandidate>;
	try {
		const url = new URL(candidate.sourceUrl ?? "");
		const host = url.hostname.toLowerCase();
		const localHosts = new Set(["localhost", "0.0.0.0", "::1"]);
		return (
			typeof candidate.id === "string" &&
			(url.protocol === "https:" || url.protocol === "http:") &&
			!localHosts.has(host) &&
			!host.startsWith("127.") &&
			!host.startsWith("10.") &&
			!host.startsWith("192.168.")
		);
	} catch {
		return false;
	}
}

export async function POST(request: Request) {
	try {
		if (!isLoopbackRequest({ request })) {
			return NextResponse.json({ error: "The local batch worker only accepts loopback requests." }, { status: 403 });
		}
		const form = await request.formData();
		const rawManifest = form.get("manifest");
		const rawCandidates = form.get("candidates");
		const collectionId = form.get("collectionId");
		const templateId = form.get("templateId");
		const rightsConfirmed = form.get("rightsConfirmed");
		if (typeof rawManifest !== "string" || typeof rawCandidates !== "string") throw new Error("Batch template and candidates are required.");
		if (typeof collectionId !== "string" || typeof templateId !== "string") throw new Error("Batch collection and template are required.");
		if (rightsConfirmed !== "true") throw new Error("Confirm your rights for the selected sources before starting a batch.");
		const manifest: unknown = JSON.parse(rawManifest);
		const candidates: unknown = JSON.parse(rawCandidates);
		if (!isLyricslopTemplateManifest(manifest)) throw new Error("Invalid locked template.");
		if (!Array.isArray(candidates) || candidates.length === 0 || !candidates.every(isCandidate)) {
			throw new Error("Approve at least one public source first.");
		}
		const mediaFiles: Array<{ id: string; file: File }> = [];
		for (const [key, value] of form.entries()) {
			if (!key.startsWith("template-media:") || !isFile(value)) continue;
			mediaFiles.push({ id: key.slice("template-media:".length), file: value });
		}
		const batch = await createBatch({
			collectionId,
			templateId,
			manifest,
			mediaFiles,
			candidates,
			origin: new URL(request.url).origin,
		});
		return NextResponse.json(batch, { status: 202 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start the local batch." }, { status: 400 });
	}
}
