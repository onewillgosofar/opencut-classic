import { NextResponse } from "next/server";
import { getBatch } from "@/lyricslop/collections/batch-server";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ batch_id: string }> }) {
	if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The local batch worker only accepts loopback requests." }, { status: 403 });
	const batch = await getBatch((await params).batch_id);
	return batch ? NextResponse.json(batch) : NextResponse.json({ error: "Batch not found." }, { status: 404 });
}
