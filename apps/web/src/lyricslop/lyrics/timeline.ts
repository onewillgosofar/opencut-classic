import {
	MIN_CUE_DURATION_MS,
	type ElevenLabsWord,
	type LyricCue,
	type LyricLine,
	type LyricSection,
} from "./contracts";

export class AlignmentMismatchError extends Error {
	constructor({ expected, received }: { expected: number; received: number }) {
		super(`ElevenLabs returned ${received} timed words, but this section contains ${expected} artist words.`);
		this.name = "AlignmentMismatchError";
	}
}

export function splitTranscriptIntoLines({ transcript }: { transcript: string }): LyricLine[] {
	const sourceLines = transcript.split(/\n+/).flatMap((line) => line.trim() ? [line.trim()] : []);
	const chunks = sourceLines.flatMap((line) => splitLineIntoChunks({ text: line }));
	return (chunks.length ? chunks : [""]).map((text, index) => ({ id: `line-${index + 1}`, text }));
}

export function hasInvalidLines({ lines }: { lines: LyricLine[] }): boolean {
	return lines.some((line) => !line.text.trim());
}

export function getSectionLines({ lines, section }: { lines: LyricLine[]; section: LyricSection }): LyricLine[] {
	const startIndex = lines.findIndex((line) => line.id === section.startLineId);
	const endIndex = lines.findIndex((line) => line.id === section.endLineId);
	if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return [];
	return lines.slice(startIndex, endIndex + 1);
}

export function sectionsOverlap({ lines, sections, nextSection }: { lines: LyricLine[]; sections: LyricSection[]; nextSection: LyricSection }): boolean {
	const nextLines = new Set(getSectionLines({ lines, section: nextSection }).map((line) => line.id));
	return sections.some((section) => section.id !== nextSection.id && getSectionLines({ lines, section }).some((line) => nextLines.has(line.id)));
}

export function flattenLinesForAlignment({ lines }: { lines: LyricLine[] }): string {
	return lines.map((line) => line.text.trim()).filter(Boolean).join("\n");
}

export function alignWordsToLines({ lines, sectionId, words }: { lines: LyricLine[]; sectionId: string; words: ElevenLabsWord[] }): LyricCue[] {
	const artistWords = lines.flatMap((line) => tokenizeArtistText({ text: line.text }).map((text) => ({ text, lineId: line.id })));
	const timedWords = words.filter((word) => word.type !== "spacing" && word.type !== "punctuation" && word.text.trim());
	if (artistWords.length !== timedWords.length) throw new AlignmentMismatchError({ expected: artistWords.length, received: timedWords.length });

	let previousEndMs = 0;
	return timedWords.map((word, index) => {
		const artistWord = artistWords[index];
		if (!artistWord) throw new AlignmentMismatchError({ expected: artistWords.length, received: timedWords.length });
		const startMs = Math.max(previousEndMs, Math.round(word.start * 1000));
		const endMs = Math.max(Math.round(word.end * 1000), startMs + MIN_CUE_DURATION_MS);
		previousEndMs = endMs;
		return {
			id: `${sectionId}-word-${index + 1}`,
			lineId: artistWord.lineId,
			text: artistWord.text,
			startMs,
			endMs,
			confidence: toConfidence(word),
		};
	});
}

export function moveSharedBoundary({ cues, leftCueIndex, requestedMs }: { cues: LyricCue[]; leftCueIndex: number; requestedMs: number }): LyricCue[] {
	const left = cues[leftCueIndex];
	const right = cues[leftCueIndex + 1];
	if (!left || !right) return cues;
	const boundary = Math.round(Math.min(Math.max(requestedMs, left.startMs + MIN_CUE_DURATION_MS), right.endMs - MIN_CUE_DURATION_MS));
	return cues.map((cue, index) => index === leftCueIndex ? { ...cue, endMs: boundary } : index === leftCueIndex + 1 ? { ...cue, startMs: boundary } : cue);
}

export function splitCueAtPlayhead({ cues, cueId, playheadMs }: { cues: LyricCue[]; cueId: string; playheadMs: number }): { cues: LyricCue[]; rightCueId: string } | null {
	const index = cues.findIndex((cue) => cue.id === cueId);
	const cue = cues[index];
	if (!cue || playheadMs <= cue.startMs + MIN_CUE_DURATION_MS || playheadMs >= cue.endMs - MIN_CUE_DURATION_MS) return null;
	const boundary = Math.round(playheadMs);
	const left = { ...cue, id: `${cue.id}-a`, endMs: boundary };
	const right = { ...cue, id: `${cue.id}-b`, startMs: boundary };
	return { cues: [...cues.slice(0, index), left, right, ...cues.slice(index + 1)], rightCueId: right.id };
}

export function getTimelineDuration({ cues }: { cues: LyricCue[] }): number {
	return cues.at(-1)?.endMs ?? 0;
}

function splitLineIntoChunks({ text }: { text: string }): string[] {
	return text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
}

function tokenizeArtistText({ text }: { text: string }): string[] {
	return text.trim().split(/\s+/).map((word) => word.trim()).filter(Boolean);
}

function toConfidence(word: ElevenLabsWord): number | undefined {
	if (typeof word.logprob === "number") return Math.exp(word.logprob);
	if (typeof word.loss === "number") return 1 / (1 + word.loss);
	return undefined;
}
