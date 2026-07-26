import { NextResponse } from "next/server";
import { ElevenLabsProviderError, alignWithElevenLabs } from "@/lib/elevenlabs";

export const runtime = "nodejs";

export async function POST(request: Request) {
	try {
		const form = await request.formData();
		const file = form.get("file");
		const text = form.get("text");
		if (!(file instanceof File) || typeof text !== "string" || !text.trim()) {
			return NextResponse.json({ error: "Audio file and corrected lyrics are required." }, { status: 400 });
		}
		return NextResponse.json(await alignWithElevenLabs({ file, text }));
	} catch (error) {
		if (error instanceof TypeError) {
			return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
		}
		const status = error instanceof ElevenLabsProviderError ? error.status : 500;
		const message = error instanceof Error ? error.message : "Alignment failed.";
		return NextResponse.json({ error: message }, { status });
	}
}
