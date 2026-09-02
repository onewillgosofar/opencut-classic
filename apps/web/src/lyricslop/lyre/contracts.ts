/**
 * Lyre: Agent-operated lyric video template system.
 * 
 * This module defines the core schema for agent-operated lyric video templates.
 * The LyricDocument is the single source of truth, replacing OpenCut project state
 * for the Lyricslop/Lyre workflow.
 */

export const LYRE_SCHEMA_VERSION = 1;

/**
 * Timed word from transcription/alignment.
 */
export interface TimedWord {
	id: string;
	text: string;
	/** Start time in milliseconds */
	startMs: number;
	/** End time in milliseconds */
	endMs: number;
	/** Optional confidence score from ASR */
	confidence?: number;
}

/**
 * Lyric look settings: how lyrics appear on screen.
 * This is the ONLY human-facing UI Nico uses.
 */
export interface LyricLook {
	/** Font family name */
	fontFamily: string;
	/** Font size (em units, typically 1-30) */
	fontSize: number;
	/** Text color (CSS color format) */
	color: string;
	/** Outline color (CSS color format) */
	outlineColor: string;
	/** Outline width in pixels */
	outlineWidth: number;
	/** Display mode: show words individually or full lines */
	displayMode: "words" | "line";
	/** When displayMode is "words", how many words to show at once (1-12) */
	wordsPerDisplay?: number;
	/** Text case transformation */
	textCase?: "normal" | "lowercase" | "uppercase";
	/** Whether to show punctuation */
	showPunctuation?: boolean;
}

/**
 * Default TikTok-style look preset.
 */
export const DEFAULT_TIKTOK_LOOK: LyricLook = {
	fontFamily: "TikTok Sans",
	fontSize: 2,
	color: "#ffffff",
	outlineColor: "#000000",
	outlineWidth: 1,
	displayMode: "words",
	wordsPerDisplay: 1,
	textCase: "normal",
	showPunctuation: true,
};

/**
 * Song metadata and audio reference.
 */
export interface SongMetadata {
	/** Song name */
	name: string;
	/** Duration in milliseconds */
	durationMs: number;
	/** Audio file reference (can be a local blob URL or data URI) */
	audioUrl: string;
	/** Optional: original filename */
	originalFilename?: string;
}

/**
 * The lyric document: immutable input for Remotion rendering.
 * This replaces the OpenCut project + template manifest boundary.
 */
export interface LyricDocument {
	/** Schema version for future compatibility */
	version: typeof LYRE_SCHEMA_VERSION;
	/** Document ID */
	id: string;
	/** Song metadata */
	song: SongMetadata;
	/** Timed words from transcription/alignment */
	words: TimedWord[];
	/** Lyric look settings (artist-controlled) */
	look: LyricLook;
	/** Video dimensions */
	dimensions: {
		width: number;
		height: number;
	};
	/** Frames per second */
	fps: number;
	/** Created timestamp */
	createdAt: string;
	/** Last updated timestamp */
	updatedAt: string;
}

/**
 * Result of the transcription API.
 */
export interface TranscriptionResult {
	/** Transcribed words with timings */
	words: TimedWord[];
	/** Full text */
	text: string;
	/** Provider used */
	provider: "elevenlabs";
}

/**
 * Result of the alignment API.
 */
export interface AlignmentResult {
	/** Aligned words with timings */
	words: TimedWord[];
}

/**
 * Remotion render input props (simplified from the OpenCut version).
 */
export interface LyreRenderProps {
	/** Video width */
	width: number;
	/** Video height */
	height: number;
	/** Frames per second */
	fps: number;
	/** Total duration in frames */
	durationInFrames: number;
	/** Footage video URL */
	videoUrl: string;
	/** Song audio URL */
	audioUrl: string;
	/** Timed lyric cues with display properties */
	lyrics: Array<{
		text: string;
		startInSeconds: number;
		endInSeconds: number;
		fontFamily: string;
		fontSize: number;
		fontWeight: string | number;
		color: string;
		outlineColor: string;
		outlineWidth: number;
		positionX: number;
		positionY: number;
		scaleX: number;
		scaleY: number;
		rotate: number;
		opacity: number;
	}>;
}

/**
 * Convert a LyricDocument to Remotion render props.
 */
export function toRenderProps(doc: LyricDocument): Omit<LyreRenderProps, "videoUrl"> {
	const durationSeconds = doc.song.durationMs / 1000;
	const durationInFrames = Math.ceil(durationSeconds * doc.fps);
	
	// Group words based on display settings
	const lyrics: LyreRenderProps["lyrics"] = [];
	const words = [...doc.words].sort((a, b) => a.startMs - b.startMs);
	const wordsPerGroup = doc.look.displayMode === "line" 
		? words.length 
		: Math.max(1, doc.look.wordsPerDisplay || 1);
	
	for (let i = 0; i < words.length; i += wordsPerGroup) {
		const group = words.slice(i, i + wordsPerGroup);
		if (group.length === 0) continue;
		
		const first = group[0]!;
		const last = group[group.length - 1]!;
		
		let text = group.map(w => w.text).join(" ");
		
		// Apply text case transformation
		if (doc.look.textCase === "lowercase") {
			text = text.toLowerCase();
		} else if (doc.look.textCase === "uppercase") {
			text = text.toUpperCase();
		}
		
		// Remove punctuation if needed
		if (!doc.look.showPunctuation) {
			text = text.replace(/[.,!?;:()[\]{}"'…]/g, "");
		}
		
		lyrics.push({
			text,
			startInSeconds: first.startMs / 1000,
			endInSeconds: last.endMs / 1000,
			fontFamily: doc.look.fontFamily,
			fontSize: doc.look.fontSize,
			fontWeight: "bold",
			color: doc.look.color,
			outlineColor: doc.look.outlineColor,
			outlineWidth: doc.look.outlineWidth,
			positionX: 0,
			positionY: 0,
			scaleX: 1,
			scaleY: 1,
			rotate: 0,
			opacity: 1,
		});
	}
	
	return {
		width: doc.dimensions.width,
		height: doc.dimensions.height,
		fps: doc.fps,
		durationInFrames,
		audioUrl: doc.song.audioUrl,
		lyrics,
	};
}

/**
 * Type guard for LyricDocument.
 */
export function isLyricDocument(value: unknown): value is LyricDocument {
	if (typeof value !== "object" || value === null) return false;
	const doc = value as Record<string, unknown>;
	return (
		typeof doc.version === "number" &&
		typeof doc.id === "string" &&
		typeof doc.song === "object" &&
		Array.isArray(doc.words) &&
		typeof doc.look === "object"
	);
}
