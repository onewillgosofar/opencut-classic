import { NextResponse } from "next/server";
import type { LyricDocument } from "@/lyricslop/lyre/contracts";

export const runtime = "nodejs";

/**
 * PATCH /api/lyre/documents/:id
 * Update a lyric document (for correcting lyrics or updating look).
 * 
 * Body can include:
 * - words: Updated word array (for lyric corrections)
 * - look: Updated look settings
 * - song.name: Updated song name
 */
export async function PATCH(
	request: Request,
	{ params }: { params: { id: string } }
) {
	try {
		const { id } = params;
		const body = await request.json();
		
		// This is a client-side storage system, so we just validate and return
		// The actual update happens client-side in IndexedDB
		
		if (!body || typeof body !== "object") {
			return NextResponse.json(
				{ error: "Request body must be a JSON object." },
				{ status: 400 }
			);
		}
		
		const updates: Partial<LyricDocument> = {
			updatedAt: new Date().toISOString(),
		};
		
		if (body.words && Array.isArray(body.words)) {
			updates.words = body.words;
		}
		
		if (body.look && typeof body.look === "object") {
			updates.look = body.look;
		}
		
		if (body.song && typeof body.song === "object") {
			updates.song = body.song;
		}
		
		return NextResponse.json({ id, updates });
		
	} catch (error) {
		const message = error instanceof Error ? error.message : "Update failed.";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

/**
 * GET /api/lyre/documents/:id
 * Get a lyric document by ID.
 * (Client-side retrieval from IndexedDB, this is just for reference)
 */
export async function GET(
	request: Request,
	{ params }: { params: { id: string } }
) {
	return NextResponse.json({
		message: "Documents are stored client-side in IndexedDB. Use the storage module to retrieve.",
		id: params.id,
	});
}
