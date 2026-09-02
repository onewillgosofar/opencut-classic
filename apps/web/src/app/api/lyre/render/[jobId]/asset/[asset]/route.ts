import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { getRenderFile } from "@/lyricslop/lyre/render-server";

export const runtime = "nodejs";

/**
 * GET /api/lyre/render/:jobId/asset/:asset
 * Serve render assets (footage, audio) to Remotion.
 */
export async function GET(
	request: Request,
	{ params }: { params: { jobId: string; asset: string } }
) {
	try {
		const { jobId, asset } = params;
		
		if (asset !== "footage" && asset !== "audio") {
			return NextResponse.json(
				{ error: "Invalid asset type." },
				{ status: 400 }
			);
		}
		
		const file = getRenderFile({ id: jobId, key: asset });
		if (!file) {
			return NextResponse.json(
				{ error: "Asset file not found." },
				{ status: 404 }
			);
		}
		
		const buffer = await readFile(file);
		const contentType = asset === "footage" ? "video/mp4" : "audio/mpeg";
		
		return new NextResponse(buffer, {
			headers: {
				"Content-Type": contentType,
			},
		});
		
	} catch (error) {
		const message = error instanceof Error ? error.message : "Failed to serve asset.";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
