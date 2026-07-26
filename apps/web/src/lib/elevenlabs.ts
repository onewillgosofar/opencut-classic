import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1";
const MAX_AUDIO_FILE_BYTES = 1024 * 1024 * 1024;

export class ElevenLabsProviderError extends Error {
	public readonly status: number;

	constructor({ message, status = 500 }: { message: string; status?: number }) {
		super(message);
		this.name = "ElevenLabsProviderError";
		this.status = status;
	}
}

export async function transcribeWithElevenLabs(file: File) {
	assertSupportedAudioFile(file);
	const form = new FormData();
	form.set("file", file, file.name);
	form.set("model_id", "scribe_v2");
	form.set("timestamps_granularity", "word");
	form.set("language_code", "de");
	form.set("tag_audio_events", "false");
	return elevenLabsRequest({ path: "/speech-to-text", body: form });
}

export async function alignWithElevenLabs({ file, text }: { file: File; text: string }) {
	assertSupportedAudioFile(file);
	const form = new FormData();
	form.set("file", file, file.name);
	form.set("text", text);
	return elevenLabsRequest({ path: "/forced-alignment", body: form });
}

export function assertSupportedAudioFile(file: File): void {
	if (file.size === 0) {
		throw new ElevenLabsProviderError({ message: "The selected audio file is empty.", status: 400 });
	}
	if (file.size > MAX_AUDIO_FILE_BYTES) {
		throw new ElevenLabsProviderError({ message: "Audio files must be smaller than 1GB.", status: 413 });
	}
	const extension = file.name.split(".").at(-1)?.toLowerCase();
	const supportedExtensions = new Set(["aac", "aiff", "flac", "m4a", "mp3", "mp4", "ogg", "wav", "webm"]);
	if (file.type && !file.type.startsWith("audio/") && !file.type.startsWith("video/")) {
		throw new ElevenLabsProviderError({ message: "Choose an audio or video file.", status: 415 });
	}
	if (!file.type && (!extension || !supportedExtensions.has(extension))) {
		throw new ElevenLabsProviderError({ message: "Choose a supported audio file.", status: 415 });
	}
}

async function elevenLabsRequest({ path, body }: { path: string; body: FormData }): Promise<unknown> {
	const apiKey = await getElevenLabsApiKey();
	const response = await fetch(`${ELEVENLABS_BASE_URL}${path}`, {
		method: "POST",
		headers: { "xi-api-key": apiKey },
		body,
	});
	if (!response.ok) {
		const detail = await response.text();
		throw new ElevenLabsProviderError({
			message: `ElevenLabs request failed (${response.status}): ${detail.slice(0, 280)}`,
			status: response.status,
		});
	}
	return response.json();
}

async function getElevenLabsApiKey(): Promise<string> {
	try {
		const { stdout } = await execFileAsync("security", [
			"find-generic-password",
			"-s",
			"lyricslop.elevenlabs",
			"-a",
			"nico",
			"-w",
		]);
		const apiKey = stdout.trim();
		if (!apiKey) throw new Error("empty keychain value");
		return apiKey;
	} catch {
		throw new ElevenLabsProviderError({
			message: "The ElevenLabs key is not available in the local macOS Keychain.",
			status: 503,
		});
	}
}
