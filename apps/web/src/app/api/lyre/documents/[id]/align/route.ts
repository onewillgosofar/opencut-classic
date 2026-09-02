import { NextResponse } from "next/server";
import { generateUUID } from "@/utils/id";
import type { AlignmentResult } from "@/lyricslop/lyre/contracts";
import { ElevenLabsProviderError, alignWithElevenLabs } from "@/lib/elevenlabs";

export const runtime = "nodejs";

/**
 * POST /api/lyre/documents/:id/align
 * Force-align corrected lyrics with the original audio.
 * 
 * This preserves the artist's corrected text while updating only the timings.
 * ElevenLabs must return the exact same word count, or the alignment is rejected.
 * 
 * Body:
 * - file: Audio file (File object)
 * - text: Corrected lyric text (string, space-separated words)
 */
export async function POST(
	request: Request,
	{ params }: { params: { id: string } }
) {
	try {
		const { id } = params;
		const form = await request.formData();
		const file = form.get("file");
		const text = form.get("text");
		
		if (!(file instanceof File) || typeof text !== "string" || !text.trim()) {
			return NextResponse.json(
				{ error: "Audio file and corrected lyrics are required." },
				{ status: 400 }
			);
		}
		
		const expectedWords = text.trim().split(/\s+/).filter(Boolean);
		if (expectedWords.length === 0) {
			return NextResponse.json(
				{ error: "Corrected lyrics cannot be empty." },
				{ status: 400 }
			);
		}
		
		// Force-align with ElevenLabs
		const transcript = await alignWithElevenLabs({ file, text });
		
		const timedWords = transcript.words.filter(
			w => w.type !== "spacing" && w.type !== "punctuation" && w.text.trim()
		);
		
		// Strict word count validation
		if (timedWords.length !== expectedWords.length) {
			return NextResponse.json(
				{
					error: `ElevenLabs returned ${timedWords.length} timed words, but your corrected lyrics contain ${expectedWords.length}. Timings were not changed.`,
					expected: expectedWords.length,
					received: timedWords.length,
				},
				{ status: 400 }
			);
		}
		
		// Map aligned timings back to corrected text
		const words = expectedWords.map((correctedText, index) => {
			const timedWord = timedWords[index]!;
			return {
				id: generateUUID(),
				text: correctedText, // Use artist's corrected text, not ASR output
				startMs: Math.round(timedWord.start * 1000),
				endMs: Math.round(timedWord.end * 1000),
				...(typeof timedWord.logprob === "number" ? { confidence: timedWord.logprob } : {}),
			};
		});
		
		const result: AlignmentResult = { words };
		
		return NextResponse.json({
			id,
			alignment: result,
			updatedAt: new Date().toISOString(),
		});
		
	} catch (error) {
		if (error instanceof TypeError) {
			return NextResponse.json(
				{ error: "Expected multipart form data." },
				{ status: 400 }
			);
		}
		const status = error instanceof ElevenLabsProviderError ? error.status : 500;
		const message = error instanceof Error ? error.message : "Alignment failed.";
		return NextResponse.json({ error: message }, { status });
	}
}
