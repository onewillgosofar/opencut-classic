import {
	createLyricSongFromTranscript,
	type LyricSong,
	type LyricSongWord,
} from "./contracts";
import {
	getApiError,
	parseElevenLabsTranscriptResponse,
} from "@/lyricslop/lyrics/contracts";
import { generateUUID } from "@/utils/id";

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

/**
 * Replaces only the timing source. The artist-authored lines and their section
 * boundaries remain the source of truth, so a provider mismatch can never
 * silently rewrite the lyric structure.
 */
export async function realignLyricSong({
	song,
}: {
	song: LyricSong;
}): Promise<Pick<LyricSong, "words" | "lines">> {
	const text = song.lines
		.map((line) => line.text.trim())
		.join("\n")
		.trim();
	const expectedWords = text ? text.split(/\s+/).filter(Boolean) : [];
	if (expectedWords.length === 0) {
		throw new Error("Add lyrics before re-aligning timings.");
	}

	const form = new FormData();
	form.set("file", song.file);
	form.set("text", text);
	const response = await fetch("/api/lyrics/align", {
		method: "POST",
		body: form,
	});
	const payload: unknown = await response.json();
	if (!response.ok) {
		throw new Error(
			getApiError({
				value: payload,
				fallback: "ElevenLabs could not align these lyrics.",
			}),
		);
	}
	const transcript = parseElevenLabsTranscriptResponse(payload);
	if (!transcript)
		throw new Error("ElevenLabs returned an invalid alignment response.");
	const timedWords = transcript.words.filter(
		(word) =>
			word.type !== "spacing" &&
			word.type !== "punctuation" &&
			word.text.trim(),
	);
	if (timedWords.length !== expectedWords.length) {
		throw new Error(
			`ElevenLabs returned ${timedWords.length} timed words, but your corrected lyrics contain ${expectedWords.length}. Timings were not changed.`,
		);
	}

	const words: LyricSongWord[] = timedWords.map((word, index) => ({
		id: generateUUID(),
		text: expectedWords[index] ?? word.text.trim(),
		startMs: Math.round(word.start * 1000),
		endMs: Math.round(word.end * 1000),
		...(typeof word.logprob === "number" ? { confidence: word.logprob } : {}),
	}));
	let offset = 0;
	const lines = song.lines.map((line) => {
		const count = line.text.trim() ? line.text.trim().split(/\s+/).length : 0;
		const wordIds = words.slice(offset, offset + count).map((word) => word.id);
		offset += count;
		return { ...line, wordIds };
	});
	return { words, lines };
}
