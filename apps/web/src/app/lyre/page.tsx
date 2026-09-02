"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import type { LyricDocument } from "@/lyricslop/lyre/contracts";
import { listDocuments } from "@/lyricslop/lyre/storage";

/**
 * Lyre: Agent-operated lyric video workspace.
 * 
 * This is the minimal human interface:
 * - List of lyric documents
 * - Access to the Look Editor for each document
 * 
 * Everything else (transcription, alignment, rendering) is agent-operated.
 */
export default function LyrePage() {
	const [documents, setDocuments] = useState<LyricDocument[]>([]);
	const [loading, setLoading] = useState(true);
	
	useEffect(() => {
		listDocuments()
			.then(setDocuments)
			.catch(console.error)
			.finally(() => setLoading(false));
	}, []);
	
	if (loading) {
		return (
			<div className="flex h-screen items-center justify-center">
				<p className="text-muted-foreground">Loading documents...</p>
			</div>
		);
	}
	
	return (
		<div className="container mx-auto max-w-4xl p-8">
			<header className="mb-8">
				<h1 className="text-3xl font-bold">Lyre</h1>
				<p className="text-muted-foreground mt-2">
					Agent-operated lyric video templates
				</p>
			</header>
			
			{documents.length === 0 ? (
				<div className="rounded-lg border border-dashed p-12 text-center">
					<p className="text-muted-foreground mb-4">
						No lyric documents yet.
					</p>
					<p className="text-muted-foreground text-sm">
						Documents are created by agents via the API.
					</p>
				</div>
			) : (
				<div className="space-y-4">
					{documents.map((doc) => (
						<div
							key={doc.id}
							className="flex items-center justify-between rounded-lg border p-4"
						>
							<div>
								<h3 className="font-medium">{doc.song.name}</h3>
								<p className="text-muted-foreground text-sm">
									{doc.words.length} words · {(doc.song.durationMs / 1000).toFixed(1)}s
								</p>
								<p className="text-muted-foreground text-xs">
									Updated {new Date(doc.updatedAt).toLocaleDateString()}
								</p>
							</div>
							<Link href={`/lyre/${doc.id}/look`}>
								<Button variant="secondary">Edit Look</Button>
							</Link>
						</div>
					))}
				</div>
			)}
			
			<footer className="text-muted-foreground mt-12 border-t pt-8 text-sm">
				<h2 className="mb-2 font-medium">Agent API</h2>
				<ul className="space-y-1">
					<li>
						<code className="rounded bg-muted px-1 py-0.5">
							POST /api/lyre/documents
						</code>{" "}
						— Create document from audio
					</li>
					<li>
						<code className="rounded bg-muted px-1 py-0.5">
							POST /api/lyre/documents/:id/align
						</code>{" "}
						— Force-align corrected lyrics
					</li>
					<li>
						<code className="rounded bg-muted px-1 py-0.5">
							POST /api/lyre/render
						</code>{" "}
						— Render video with document + footage
					</li>
				</ul>
			</footer>
		</div>
	);
}
