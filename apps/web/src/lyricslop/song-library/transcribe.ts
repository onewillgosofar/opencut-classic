import { createLyricSongFromTranscript, type LyricSong } from "./contracts";
import {
	getApiError,
	parseElevenLabsTranscriptResponse,
} from "@/lyricslop/lyrics/contracts";

export async function transcribeLyricSong({
	file,
	durationMs,
}: {
	file: File;
	durationMs: number;
}): Promise<LyricSong> {
	const form = new FormData();
	form.set("file", file);
	const response = await fetch("/api/lyrics/transcribe", {
		method: "POST",
		body: form,
	});
	const payload: unknown = await response.json();
	if (!response.ok) {
		throw new Error(
			getApiError({
				value: payload,
				fallback: "ElevenLabs could not transcribe this song.",
			}),
		);
	}
	const transcript = parseElevenLabsTranscriptResponse(payload);
	if (!transcript)
		throw new Error("ElevenLabs returned an invalid lyric transcript.");
	return createLyricSongFromTranscript({ file, durationMs, transcript });
}
