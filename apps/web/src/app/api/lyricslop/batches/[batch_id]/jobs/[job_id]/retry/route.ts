import { NextResponse } from "next/server";
import { retryBatchJob } from "@/lyricslop/collections/batch-server";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ batch_id: string; job_id: string }> }) {
	if (!isLoopbackRequest({ request })) return NextResponse.json({ error: "The local batch worker only accepts loopback requests." }, { status: 403 });
	const { batch_id, job_id } = await params;
	const batch = await retryBatchJob({ batchId: batch_id, jobId: job_id });
	return batch ? NextResponse.json(batch, { status: 202 }) : NextResponse.json({ error: "Only failed jobs can be retried." }, { status: 404 });
}
