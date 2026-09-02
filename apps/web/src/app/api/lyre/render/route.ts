import { NextResponse } from "next/server";
import { createRenderJob } from "@/lyricslop/lyre/render-server";
import type { LyricDocument } from "@/lyricslop/lyre/contracts";
import { isLyricDocument } from "@/lyricslop/lyre/contracts";

export const runtime = "nodejs";

/**
 * POST /api/lyre/render
 * Create a render job for a lyric document + footage.
 * 
 * Agent workflow:
 * 1. Create/update lyric document via /api/lyre/documents
 * 2. POST here with:
 *    - document: LyricDocument JSON
 *    - audio: Audio file (File)
 *    - footage: Video file (File) OR footageUrl: string
 * 3. GET /api/lyre/render/:jobId to poll status
 * 4. When completed, download from /api/lyre/render/:jobId/output
 */
export async function POST(request: Request) {
	try {
		const form = await request.formData();
		const documentJson = form.get("document");
		const audioFile = form.get("audio");
		const footageFile = form.get("footage");
		const footageUrl = form.get("footageUrl");
		
		if (typeof documentJson !== "string") {
			return NextResponse.json(
				{ error: "document JSON is required." },
				{ status: 400 }
			);
		}
		
		let document: LyricDocument;
		try {
			document = JSON.parse(documentJson);
		} catch {
			return NextResponse.json(
				{ error: "document must be valid JSON." },
				{ status: 400 }
			);
		}
		
		if (!isLyricDocument(document)) {
			return NextResponse.json(
				{ error: "Invalid lyric document format." },
				{ status: 400 }
			);
		}
		
		if (!(audioFile instanceof File)) {
			return NextResponse.json(
				{ error: "audio file is required." },
				{ status: 400 }
			);
		}
		
		const origin = new URL(request.url).origin;
		
		const job = await createRenderJob({
			document,
			audioFile,
			footageFile: footageFile instanceof File ? footageFile : null,
			footageUrl: typeof footageUrl === "string" ? footageUrl : null,
			origin,
		});
		
		return NextResponse.json({ job });
		
	} catch (error) {
		const message = error instanceof Error ? error.message : "Render job creation failed.";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
