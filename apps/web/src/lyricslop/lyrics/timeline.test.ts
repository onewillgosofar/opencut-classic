import { describe, expect, test } from "bun:test";
import type { LyricCue, LyricLine, LyricSection } from "./contracts";
import { parseElevenLabsTranscriptResponse } from "./contracts";
import {
	AlignmentMismatchError,
	alignWordsToLines,
	getSectionLines,
	hasInvalidLines,
	moveSharedBoundary,
	sectionsOverlap,
	splitCueAtPlayhead,
	splitTranscriptIntoLines,
} from "./timeline";

const lines: LyricLine[] = [
	{ id: "one", text: "Ich bin hier" },
	{ id: "two", text: "und bleibe da" },
	{ id: "three", text: "bis es hell wird" },
];
const section = ({ id, startLineId, endLineId }: { id: string; startLineId: string; endLineId: string }): LyricSection => ({ id, label: "Hook", startLineId, endLineId });
const cue = ({ id, startMs, endMs }: { id: string; startMs: number; endMs: number }): LyricCue => ({ id, lineId: "one", text: id, startMs, endMs });

describe("artist-authored lyric structure", () => {
	test("keeps artist lines intact and only seeds sentence breaks", () => {
		const result = splitTranscriptIntoLines({ transcript: "eins zwei drei vier fünf sechs sieben acht neun" });
		expect(result.map((line) => line.text)).toEqual(["eins zwei drei vier fünf sechs sieben acht neun"]);
	});

	test("only marks empty artist lines as invalid", () => {
		expect(hasInvalidLines({ lines: [{ id: "empty", text: "" }] })).toBe(true);
		expect(hasInvalidLines({ lines: [{ id: "long", text: "eins zwei drei vier fünf sechs sieben acht neun" }] })).toBe(false);
		expect(hasInvalidLines({ lines: [{ id: "valid", text: "eins zwei" }] })).toBe(false);
	});

	test("sections use whole consecutive lines and reject overlap", () => {
		const hook = section({ id: "hook", startLineId: "one", endLineId: "two" });
		expect(getSectionLines({ lines, section: hook }).map((line) => line.id)).toEqual(["one", "two"]);
		expect(sectionsOverlap({ lines, sections: [hook], nextSection: section({ id: "verse", startLineId: "two", endLineId: "three" }) })).toBe(true);
	});
});

describe("section timing", () => {
	test("accepts ElevenLabs forced-alignment responses without a transcript text field", () => {
		const result = parseElevenLabsTranscriptResponse({ words: [{ text: "Hook", start: 1, end: 1.2, loss: 0.1 }] });
		expect(result).toEqual(expect.objectContaining({ text: "Hook", words: [expect.objectContaining({ text: "Hook" })] }));
	});

	test("maps timed provider words back onto artist lines in order", () => {
		const cues = alignWordsToLines({ lines: lines.slice(0, 2), sectionId: "hook", words: [
			{ text: "Ich", start: 1, end: 1.1, type: "word" }, { text: "bin", start: 1.1, end: 1.2, type: "word" }, { text: "hier", start: 1.2, end: 1.3, type: "word" },
			{ text: "und", start: 1.4, end: 1.5, type: "word" }, { text: "bleibe", start: 1.5, end: 1.6, type: "word" }, { text: "da", start: 1.6, end: 1.7, type: "word" },
		] });
		expect(cues.map((item) => [item.text, item.lineId])).toEqual([["Ich", "one"], ["bin", "one"], ["hier", "one"], ["und", "two"], ["bleibe", "two"], ["da", "two"]]);
	});

	test("does not store a timing when alignment word counts diverge", () => {
		expect(() => alignWordsToLines({ lines: lines.slice(0, 1), sectionId: "hook", words: [{ text: "Ich", start: 0, end: 0.1, type: "word" }] })).toThrow(AlignmentMismatchError);
	});

	test("moves one shared boundary without collapsing either word", () => {
		const cues = moveSharedBoundary({ cues: [cue({ id: "first", startMs: 100, endMs: 240 }), cue({ id: "second", startMs: 240, endMs: 420 })], leftCueIndex: 0, requestedMs: 999 });
		expect(cues[0]?.endMs).toBe(380);
		expect(cues[1]?.startMs).toBe(380);
	});

	test("splits one selected word into two editable equal-text clips", () => {
		const result = splitCueAtPlayhead({ cues: [cue({ id: "word", startMs: 100, endMs: 500 })], cueId: "word", playheadMs: 280 });
		expect(result?.cues.map((item) => [item.id, item.text, item.startMs, item.endMs])).toEqual([["word-a", "word", 100, 280], ["word-b", "word", 280, 500]]);
		expect(result?.rightCueId).toBe("word-b");
	});
});
