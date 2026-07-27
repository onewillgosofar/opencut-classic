"use client";

import dynamic from "next/dynamic";

const LyricsReviewDesk = dynamic(
	() =>
		import("@/lyricslop/lyrics/lyrics-review-desk").then(
			(module) => module.LyricsReviewDesk,
		),
	{
		ssr: false,
		loading: () => (
			<main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
				Loading lyric editor…
			</main>
		),
	},
);

export function LyricsReviewClient() {
	return <LyricsReviewDesk />;
}
