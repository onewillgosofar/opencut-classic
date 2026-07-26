import { NextResponse } from "next/server";
import { getRenderJob } from "@/lyricslop/render/server";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	...[request, { params }]: [Request, { params: Promise<{ job_id: string }> }]
) {
	if (!isLoopbackRequest({ request })) {
		return NextResponse.json(
			{ error: "The local renderer only accepts loopback requests." },
			{ status: 403 },
		);
	}
	const { job_id: id } = await params;
	const job = getRenderJob({ id });
	if (!job)
		return NextResponse.json(
			{ error: "Render job not found." },
			{ status: 404 },
		);
	return NextResponse.json(job);
}
