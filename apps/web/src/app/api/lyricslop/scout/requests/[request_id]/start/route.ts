import { NextResponse } from "next/server";
import { completeCodexScoutRequest, failCodexScoutRequest, getCodexScoutRequest, startCodexScoutRequest } from "@/lyricslop/collections/codex-scout-bridge";
import { monidScoutProvider } from "@/lyricslop/collections/scout";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ request_id: string }> }) {
	if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The local scout bridge only accepts loopback requests." }, { status: 403 });
	const id = (await params).request_id;
	const scout = await getCodexScoutRequest(id);
	if (!scout) return NextResponse.json({ error: "Scout request not found." }, { status: 404 });
	if (scout.status === "ready") return NextResponse.json(scout);
	await startCodexScoutRequest(id);
	try {
		const candidates = await monidScoutProvider.scout({ collectionId: scout.collectionId, brief: scout.brief });
		return NextResponse.json(await completeCodexScoutRequest({ id, candidates, note: "Local Monid worker completed the public-source shortlist. Review every result before download." }));
	} catch (error) {
		const failed = await failCodexScoutRequest({ id, note: error instanceof Error ? error.message : "The local Monid worker could not complete this scout." });
		return NextResponse.json(failed, { status: 400 });
	}
}
