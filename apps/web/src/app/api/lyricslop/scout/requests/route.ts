import { NextResponse } from "next/server";
import { createCodexScoutRequest, listCodexScoutRequests } from "@/lyricslop/collections/codex-scout-bridge";
import type { CollectionBrief } from "@/lyricslop/collections/contracts";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The Codex scout bridge only accepts loopback requests." }, { status: 403 });
	return NextResponse.json({ requests: await listCodexScoutRequests() });
}

export async function POST(request: Request) {
	try {
		if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The Codex scout bridge only accepts loopback requests." }, { status: 403 });
		const input = await request.json() as { collectionId?: unknown; brief?: unknown };
		if (typeof input.collectionId !== "string" || !input.brief || typeof input.brief !== "object") throw new Error("A collection and scout brief are required.");
		const brief = input.brief as CollectionBrief;
		if (!brief.prompt?.trim() || !Array.isArray(brief.referenceUrls) || brief.referenceUrls.length < 2 || !Array.isArray(brief.platforms) || brief.platforms.length === 0) {
			throw new Error("Add a creative direction, 2–5 references and at least one platform first.");
		}
		return NextResponse.json(await createCodexScoutRequest({ collectionId: input.collectionId, brief }), { status: 201 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create a local scout request." }, { status: 400 });
	}
}
