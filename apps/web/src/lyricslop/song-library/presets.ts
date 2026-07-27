import type { LyricSectionKind } from "./contracts";

export type LyricPresetId = "tiktok-default" | "line-karaoke" | "wall-of-text";

export interface LyricPreset {
	id: LyricPresetId;
	name: string;
	description: string;
	preview: string;
	style: {
		fontFamily: string;
		fontSize: number;
		fontWeight: "normal" | "bold";
		color: string;
		outlineColor: string;
		outlineWidth: number;
		verticalAlign: "top" | "middle" | "bottom";
		marginVerticalRatio?: number;
	};
	display: {
		mode: "words" | "line";
		wordsPerDisplay?: number;
	};
	formatting: "normal" | "lowercase" | "uppercase";
	showPunctuation: boolean;
}

export const LYRIC_PRESETS: LyricPreset[] = [
	{
		id: "tiktok-default",
		name: "TikTok Default",
		description: "1 word · centre · TikTok Sans",
		preview: "meinen",
		style: {
			fontFamily: "TikTok Sans",
			fontSize: 2,
			fontWeight: "bold",
			color: "#ffffff",
			outlineColor: "#000000",
			outlineWidth: 1,
			verticalAlign: "middle",
		},
		display: { mode: "words", wordsPerDisplay: 1 },
		formatting: "normal",
		showPunctuation: true,
	},
	{
		id: "line-karaoke",
		name: "Line karaoke",
		description: "one artist line · centre",
		preview: "ich öffne mein Herz",
		style: {
			fontFamily: "TikTok Sans",
			fontSize: 2,
			fontWeight: "bold",
			color: "#ffffff",
			outlineColor: "#000000",
			outlineWidth: 1,
			verticalAlign: "middle",
		},
		display: { mode: "line" },
		formatting: "normal",
		showPunctuation: true,
	},
	{
		id: "wall-of-text",
		name: "Wall of text",
		description: "12 words · upper middle",
		preview: "ich öffne mein Herz du öffnest dein Body",
		style: {
			fontFamily: "TikTok Sans",
			fontSize: 1.6,
			fontWeight: "bold",
			color: "#ffffff",
			outlineColor: "#000000",
			outlineWidth: 1,
			verticalAlign: "top",
			marginVerticalRatio: 0.26,
		},
		display: { mode: "words", wordsPerDisplay: 12 },
		formatting: "normal",
		showPunctuation: true,
	},
];

export function getLyricPreset({ id }: { id: string }): LyricPreset {
	return LYRIC_PRESETS.find((preset) => preset.id === id) ?? LYRIC_PRESETS[0];
}

export const SECTION_KIND_LABELS: Record<LyricSectionKind, string> = {
	hook: "Hook",
	verse: "Verse",
	bridge: "Bridge",
	intro: "Intro",
	outro: "Outro",
	custom: "Custom",
};
