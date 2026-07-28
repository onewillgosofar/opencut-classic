import { NextResponse } from "next/server";
import { completeCodexScoutRequest, failCodexScoutRequest } from "@/lyricslop/collections/codex-scout-bridge";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ request_id: string }> }) {
	try {
		if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The Codex scout bridge only accepts loopback requests." }, { status: 403 });
		const input = await request.json() as { candidates?: unknown; note?: unknown; error?: unknown };
		const { request_id: id } = await params;
		if (typeof input.error === "string") {
			const failed = await failCodexScoutRequest({ id, note: input.error });
			return failed ? NextResponse.json(failed) : NextResponse.json({ error: "Scout request not found." }, { status: 404 });
		}
		const completed = await completeCodexScoutRequest({ id, candidates: input.candidates, ...(typeof input.note === "string" ? { note: input.note } : {}) });
		return completed ? NextResponse.json(completed) : NextResponse.json({ error: "Scout request not found." }, { status: 404 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save Codex recommendations." }, { status: 400 });
	}
}
