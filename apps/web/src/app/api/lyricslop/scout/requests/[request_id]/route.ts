import { NextResponse } from "next/server";
import { getCodexScoutRequest } from "@/lyricslop/collections/codex-scout-bridge";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ request_id: string }> }) {
	if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The Codex scout bridge only accepts loopback requests." }, { status: 403 });
	const scout = await getCodexScoutRequest((await params).request_id);
	return scout ? NextResponse.json(scout) : NextResponse.json({ error: "Scout request not found." }, { status: 404 });
}
