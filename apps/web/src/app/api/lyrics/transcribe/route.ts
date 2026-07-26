import { NextResponse } from "next/server";
import { ElevenLabsProviderError, transcribeWithElevenLabs } from "@/lib/elevenlabs";

export const runtime = "nodejs";

export async function POST(request: Request) {
	try {
		const form = await request.formData();
		const file = form.get("file");
		if (!(file instanceof File)) {
			return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
		}
		return NextResponse.json(await transcribeWithElevenLabs(file));
	} catch (error) {
		if (error instanceof TypeError) {
			return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
		}
		const status = error instanceof ElevenLabsProviderError ? error.status : 500;
		const message = error instanceof Error ? error.message : "Transcription failed.";
		return NextResponse.json({ error: message }, { status });
	}
}
