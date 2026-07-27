import { describe, expect, test } from "bun:test";
import type { LyricSong } from "./contracts";
import {
	createSection,
	getSectionDisplayColor,
	getSectionDisplayName,
	getSectionRange,
	getWordBoundaries,
	snapToWordBoundary,
	splitSectionAtLine,
} from "./structure";
import { getLyricPreset } from "./presets";

function makeSong(): LyricSong {
	return {
		id: "song",
		schemaVersion: 1,
		name: "Song",
		file: new File(["audio"], "song.mp3", { type: "audio/mpeg" }),
		durationMs: 5_000,
		provider: "elevenlabs",
		status: "ready",
		masterVersion: 1,
		words: [
			{ id: "w1", text: "eins", startMs: 500, endMs: 900 },
			{ id: "w2", text: "zwei", startMs: 950, endMs: 1_300 },
			{ id: "w3", text: "drei", startMs: 1_800, endMs: 2_200 },
			{ id: "w4", text: "vier", startMs: 2_250, endMs: 2_700 },
		],
		lines: [
			{ id: "l1", text: "eins zwei", wordIds: ["w1", "w2"] },
			{ id: "l2", text: "drei vier", wordIds: ["w3", "w4"] },
		],
		sections: [],
		createdAt: "2026-07-27T00:00:00.000Z",
		updatedAt: "2026-07-27T00:00:00.000Z",
	};
}

describe("Quick Create song structure", () => {
	test("numbers repeated sections and gives them visibly different colors", () => {
		const song = makeSong();
		const first = createSection({
			song,
			kind: "hook",
			lineIds: ["l1"],
		});
		const withFirst = { ...song, sections: first };
		const sections = createSection({
			song: withFirst,
			kind: "hook",
			lineIds: ["l2"],
		});
		const withBoth = { ...song, sections };

		expect(
			sections.map((section) =>
				getSectionDisplayName({ song: withBoth, section }),
			),
		).toEqual(["Hook 1", "Hook 2"]);
		expect(
			getSectionDisplayColor({ song: withBoth, section: sections[0] }),
		).not.toBe(
			getSectionDisplayColor({ song: withBoth, section: sections[1] }),
		);
	});

	test("derives section ranges from exact first and last word boundaries", () => {
		const song = makeSong();
		const [section] = createSection({
			song,
			kind: "hook",
			lineIds: ["l1", "l2"],
		});
		expect(
			getSectionRange({ song: { ...song, sections: [section] }, section }),
		).toEqual({
			startMs: 500,
			endMs: 2_700,
			sectionId: section.id,
		});
	});

	test("splits a section into named variants without touching the artist timing", () => {
		const song = makeSong();
		const [verse] = createSection({
			song,
			kind: "verse",
			lineIds: ["l1", "l2"],
		});
		const withVerse = { ...song, sections: [verse] };
		const sections = splitSectionAtLine({
			song: withVerse,
			sectionId: verse.id,
			afterLineId: "l1",
		});
		const splitSong = { ...song, sections };

		expect(
			sections.map((section) =>
				getSectionDisplayName({ song: splitSong, section }),
			),
		).toEqual(["Verse 1a", "Verse 1b"]);
		expect(
			getSectionDisplayColor({ song: splitSong, section: sections[0] }),
		).not.toBe(
			getSectionDisplayColor({ song: splitSong, section: sections[1] }),
		);
		expect(getSectionRange({ song: splitSong, section: sections[0] })).toEqual({
			startMs: 500,
			endMs: 1_300,
			sectionId: sections[0].id,
		});
		expect(getSectionRange({ song: splitSong, section: sections[1] })).toEqual({
			startMs: 1_800,
			endMs: 2_700,
			sectionId: sections[1].id,
		});
		expect(splitSong.words).toEqual(song.words);
		expect(splitSong.lines).toEqual(song.lines);
	});

	test("snaps custom handles to the nearest word boundary", () => {
		const song = makeSong();
		const boundaries = getWordBoundaries({ song });
		expect(snapToWordBoundary({ valueMs: 1_760, boundaries })).toBe(1_800);
		expect(snapToWordBoundary({ valueMs: 2_660, boundaries })).toBe(2_700);
	});

	test("keeps TikTok default renderer values central and stable", () => {
		const preset = getLyricPreset({ id: "tiktok-default" });
		expect(preset.style).toMatchObject({
			fontFamily: "TikTok Sans",
			fontSize: 2,
			color: "#ffffff",
			outlineColor: "#000000",
			outlineWidth: 1,
			verticalAlign: "middle",
		});
		expect(preset.display).toEqual({ mode: "words", wordsPerDisplay: 1 });
	});
});
