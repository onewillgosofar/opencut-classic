import { generateUUID } from "@/utils/id";
import {
	makeSectionName,
	sectionColor,
	type LyricSectionKind,
	type LyricSong,
	type LyricSongLine,
	type LyricSongSection,
	type LyricSongWord,
} from "./contracts";

export interface LyricSongRange {
	startMs: number;
	endMs: number;
	sectionId?: string;
}

export function reviseLyricSong({
	song,
	update,
}: {
	song: LyricSong;
	update: Partial<LyricSong>;
}): LyricSong {
	return {
		...song,
		...update,
		masterVersion: song.masterVersion + 1,
		updatedAt: new Date().toISOString(),
	};
}

export function getSectionOccurrence({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): number {
	const roots: string[] = [];
	for (const candidate of getSectionsInTimelineOrder({ song })) {
		if (candidate.kind !== section.kind) continue;
		const rootId = candidate.splitGroupId ?? candidate.id;
		if (!roots.includes(rootId)) roots.push(rootId);
	}
	return roots.indexOf(section.splitGroupId ?? section.id) + 1;
}

function getSectionsInTimelineOrder({ song }: { song: LyricSong }) {
	return [...song.sections].sort(
		(left, right) =>
			song.lines.findIndex((line) => line.id === left.startLineId) -
			song.lines.findIndex((line) => line.id === right.startLineId),
	);
}

function getSectionPieceOccurrence({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): number {
	return (
		getSectionsInTimelineOrder({ song })
			.filter((candidate) => candidate.kind === section.kind)
			.findIndex((candidate) => candidate.id === section.id) + 1
	);
}

export function getSectionDisplayName({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): string {
	const variant = section.variant ?? "";
	if (section.kind === "custom") return `${section.name}${variant}`;
	const label = `${section.kind.slice(0, 1).toUpperCase()}${section.kind.slice(1)}`;
	return `${label} ${getSectionOccurrence({ song, section })}${variant}`;
}

export function getSectionDisplayColor({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): string {
	return sectionColor({
		kind: section.kind,
		occurrence: getSectionPieceOccurrence({ song, section }),
	});
}

export function normalizeSections({
	song,
	sections,
}: {
	song: LyricSong;
	sections: LyricSongSection[];
}): LyricSongSection[] {
	const draft = { ...song, sections };
	const ordered = getSectionsInTimelineOrder({ song: draft });
	const splitGroups = new Map<string, LyricSongSection[]>();
	for (const section of ordered) {
		if (!section.splitGroupId) continue;
		const entries = splitGroups.get(section.splitGroupId) ?? [];
		entries.push(section);
		splitGroups.set(section.splitGroupId, entries);
	}
	const variantById = new Map<string, string | undefined>();
	for (const entries of splitGroups.values()) {
		entries.forEach((section, index) => {
			variantById.set(
				section.id,
				entries.length > 1 ? alphabeticVariant(index) : undefined,
			);
		});
	}
	const withVariants = ordered.map((section) => ({
		...section,
		variant: variantById.get(section.id),
	}));
	const normalizedDraft = { ...song, sections: withVariants };
	return withVariants.map((section) => ({
		...section,
		name:
			section.kind === "custom"
				? section.name
				: getSectionDisplayName({ song: normalizedDraft, section }),
		color: getSectionDisplayColor({ song: normalizedDraft, section }),
	}));
}

export function getSectionForLine({
	song,
	lineId,
}: {
	song: LyricSong;
	lineId: string;
}): LyricSongSection | undefined {
	const lineIndex = song.lines.findIndex((line) => line.id === lineId);
	return song.sections.find((section) => {
		const startIndex = song.lines.findIndex(
			(line) => line.id === section.startLineId,
		);
		const endIndex = song.lines.findIndex(
			(line) => line.id === section.endLineId,
		);
		return lineIndex >= startIndex && lineIndex <= endIndex;
	});
}

export function getLineWords({
	song,
	line,
}: {
	song: LyricSong;
	line: LyricSongLine;
}): LyricSongWord[] {
	const words = new Map(song.words.map((word) => [word.id, word]));
	return line.wordIds
		.map((wordId) => words.get(wordId))
		.filter((word): word is LyricSongWord => Boolean(word));
}

export function getSectionLineIds({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): string[] {
	const startIndex = song.lines.findIndex(
		(line) => line.id === section.startLineId,
	);
	const endIndex = song.lines.findIndex(
		(line) => line.id === section.endLineId,
	);
	if (startIndex < 0 || endIndex < startIndex) return [];
	return song.lines.slice(startIndex, endIndex + 1).map((line) => line.id);
}

export function getSectionRange({
	song,
	section,
}: {
	song: LyricSong;
	section: LyricSongSection;
}): LyricSongRange | null {
	const lineIds = new Set(getSectionLineIds({ song, section }));
	const words = song.lines
		.filter((line) => lineIds.has(line.id))
		.flatMap((line) => getLineWords({ song, line }));
	if (words.length === 0) return null;
	return {
		startMs: words[0].startMs,
		endMs: words[words.length - 1].endMs,
		sectionId: section.id,
	};
}

function alphabeticVariant(index: number): string {
	let value = index + 1;
	let result = "";
	while (value > 0) {
		value -= 1;
		result = String.fromCharCode(97 + (value % 26)) + result;
		value = Math.floor(value / 26);
	}
	return result;
}

/**
 * Splits one visual song section at a karaoke-line boundary. The audio and
 * aligned word cues are intentionally untouched: this only creates two
 * independently selectable structural ranges (for example Verse 1a / 1b).
 */
export function splitSectionAtLine({
	song,
	sectionId,
	afterLineId,
}: {
	song: LyricSong;
	sectionId: string;
	afterLineId: string;
}): LyricSongSection[] {
	const section = song.sections.find((candidate) => candidate.id === sectionId);
	if (!section) throw new Error("Section could not be found.");
	const startIndex = song.lines.findIndex(
		(line) => line.id === section.startLineId,
	);
	const endIndex = song.lines.findIndex(
		(line) => line.id === section.endLineId,
	);
	const splitIndex = song.lines.findIndex((line) => line.id === afterLineId);
	if (
		startIndex < 0 ||
		endIndex < startIndex ||
		splitIndex < startIndex ||
		splitIndex >= endIndex
	) {
		throw new Error("Choose a boundary inside the selected section.");
	}

	const rootId = section.splitGroupId ?? section.id;
	const left: LyricSongSection = {
		...section,
		id: generateUUID(),
		endLineId: afterLineId,
		splitGroupId: rootId,
	};
	const right: LyricSongSection = {
		...section,
		id: generateUUID(),
		startLineId: song.lines[splitIndex + 1].id,
		splitGroupId: rootId,
	};
	const replaced = song.sections.flatMap((candidate) =>
		candidate.id === section.id ? [left, right] : [candidate],
	);
	const fragments = getSectionsInTimelineOrder({
		song: { ...song, sections: replaced },
	}).filter((candidate) => (candidate.splitGroupId ?? candidate.id) === rootId);
	const sections = replaced.map((candidate) => {
		const fragmentIndex = fragments.findIndex(
			(fragment) => fragment.id === candidate.id,
		);
		return fragmentIndex >= 0
			? {
					...candidate,
					splitGroupId: rootId,
					variant: alphabeticVariant(fragmentIndex),
				}
			: candidate;
	});
	return normalizeSections({ song, sections });
}

export function getSongRange({ song }: { song: LyricSong }): LyricSongRange {
	return {
		startMs: 0,
		endMs: song.durationMs,
	};
}

export function getWordBoundaries({ song }: { song: LyricSong }): number[] {
	return [
		...new Set([
			0,
			...song.words.flatMap((word) => [word.startMs, word.endMs]),
			song.durationMs,
		]),
	].sort((left, right) => left - right);
}

export function snapToWordBoundary({
	valueMs,
	boundaries,
}: {
	valueMs: number;
	boundaries: number[];
}): number {
	return boundaries.reduce(
		(closest, boundary) =>
			Math.abs(boundary - valueMs) < Math.abs(closest - valueMs)
				? boundary
				: closest,
		boundaries[0] ?? 0,
	);
}

export function createSection({
	song,
	kind,
	customName,
	lineIds,
}: {
	song: LyricSong;
	kind: LyricSectionKind;
	customName?: string;
	lineIds: string[];
}): LyricSongSection[] {
	const indexes = lineIds
		.map((id) => song.lines.findIndex((line) => line.id === id))
		.filter((index) => index >= 0)
		.sort((left, right) => left - right);
	if (
		indexes.length === 0 ||
		indexes[indexes.length - 1] - indexes[0] + 1 !== indexes.length
	) {
		throw new Error("Select consecutive lyric lines for a section.");
	}
	const overlaps = song.sections.filter((existing) => {
		const start = song.lines.findIndex(
			(line) => line.id === existing.startLineId,
		);
		const end = song.lines.findIndex((line) => line.id === existing.endLineId);
		return indexes[0] <= end && indexes[indexes.length - 1] >= start;
	});
	if (overlaps.some((section) => section.kind !== kind)) {
		throw new Error(
			"This range overlaps a different section. Choose that section type to replace it.",
		);
	}
	const remaining = song.sections.filter(
		(section) => !overlaps.some((overlap) => overlap.id === section.id),
	);
	const section: LyricSongSection = {
		id: generateUUID(),
		kind,
		name: makeSectionName({ kind, sections: remaining, customName }),
		startLineId: song.lines[indexes[0]].id,
		endLineId: song.lines[indexes[indexes.length - 1]].id,
		color: sectionColor({ kind }),
	};
	return normalizeSections({ song, sections: [...remaining, section] });
}
