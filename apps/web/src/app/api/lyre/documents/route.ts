import { NextResponse } from "next/server";
import { generateUUID } from "@/utils/id";
import type { LyricDocument, TranscriptionResult } from "@/lyricslop/lyre/contracts";
import { DEFAULT_TIKTOK_LOOK, LYRE_SCHEMA_VERSION } from "@/lyricslop/lyre/contracts";
import { ElevenLabsProviderError, transcribeWithElevenLabs } from "@/lib/elevenlabs";

export const runtime = "nodejs";

/**
 * POST /api/lyre/documents
 * Create a new lyric document from an audio file.
 * 
 * Agent workflow:
 * 1. POST audio file here → get back a document with transcribed words
 * 2. Correct lyrics if needed via PATCH /api/lyre/documents/:id
 * 3. Re-align timings via POST /api/lyre/documents/:id/align
 * 4. Update look via PATCH /api/lyre/documents/:id
 * 5. Render via POST /api/lyre/render with document ID + footage
 */
export async function POST(request: Request) {
	try {
		const form = await request.formData();
		const file = form.get("file");
		const name = form.get("name");
		
		if (!(file instanceof File)) {
			return NextResponse.json(
				{ error: "Audio file is required." },
				{ status: 400 }
			);
		}
		
		// Transcribe the audio
		const transcript = await transcribeWithElevenLabs(file);
		
		// Get audio duration from file metadata
		const audioBuffer = await file.arrayBuffer();
		const audioBlob = new Blob([audioBuffer], { type: file.type });
		const audioUrl = URL.createObjectURL(audioBlob);
		
		// Create audio element to get duration (this is a server-side workaround)
		// In practice, the client should provide the duration or we probe with ffmpeg
		const durationMs = Math.round((transcript.words[transcript.words.length - 1]?.end || 0) * 1000) + 1000;
		
		// Map transcription result to our schema
		const words = transcript.words
			.filter(w => w.type !== "spacing" && w.type !== "punctuation" && w.text.trim())
			.map(w => ({
				id: generateUUID(),
				text: w.text.trim(),
				startMs: Math.round(w.start * 1000),
				endMs: Math.round(w.end * 1000),
				...(typeof w.logprob === "number" ? { confidence: w.logprob } : {}),
			}));
		
		const now = new Date().toISOString();
		const document: LyricDocument = {
			version: LYRE_SCHEMA_VERSION,
			id: generateUUID(),
			song: {
				name: typeof name === "string" && name ? name : file.name.replace(/\.[^.]+$/, ""),
				durationMs,
				audioUrl: "", // Will be stored client-side
				originalFilename: file.name,
			},
			words,
			look: { ...DEFAULT_TIKTOK_LOOK },
			dimensions: {
				width: 1080,
				height: 1920, // Vertical video (TikTok/Instagram)
			},
			fps: 30,
			createdAt: now,
			updatedAt: now,
		};
		
		return NextResponse.json({
			document,
			transcription: {
				words,
				text: transcript.text,
				provider: "elevenlabs" as const,
			} satisfies TranscriptionResult,
		});
		
	} catch (error) {
		if (error instanceof TypeError) {
			return NextResponse.json(
				{ error: "Expected multipart form data." },
				{ status: 400 }
			);
		}
		const status = error instanceof ElevenLabsProviderError ? error.status : 500;
		const message = error instanceof Error ? error.message : "Document creation failed.";
		return NextResponse.json({ error: message }, { status });
	}
}
