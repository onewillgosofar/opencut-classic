import { NextResponse } from "next/server";
import { getRenderJob } from "@/lyricslop/lyre/render-server";

export const runtime = "nodejs";

/**
 * GET /api/lyre/render/:jobId
 * Poll render job status.
 */
export async function GET(
	request: Request,
	{ params }: { params: { jobId: string } }
) {
	try {
		const { jobId } = params;
		const job = getRenderJob({ id: jobId });
		
		if (!job) {
			return NextResponse.json(
				{ error: "Render job not found." },
				{ status: 404 }
			);
		}
		
		return NextResponse.json({ job });
		
	} catch (error) {
		const message = error instanceof Error ? error.message : "Failed to get job status.";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
