"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import type { LyricDocument, LyricLook } from "@/lyricslop/lyre/contracts";
import { getDocument, saveDocument } from "@/lyricslop/lyre/storage";
import { LyreLookEditor } from "@/lyricslop/lyre/look-editor";

/**
 * Lyric Look Editor Page
 * 
 * The ONLY human GUI Nico uses: edit how lyrics look.
 */
export default function LookEditorPage({ params }: { params: { id: string } }) {
	const router = useRouter();
	const [document, setDocument] = useState<LyricDocument | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	
	useEffect(() => {
		getDocument(params.id)
			.then(setDocument)
			.catch(console.error)
			.finally(() => setLoading(false));
	}, [params.id]);
	
	const handleUpdate = async (look: LyricLook) => {
		if (!document) return;
		
		setSaving(true);
		try {
			const updated: LyricDocument = {
				...document,
				look,
				updatedAt: new Date().toISOString(),
			};
			await saveDocument(updated);
			setDocument(updated);
		} catch (error) {
			console.error("Failed to save document:", error);
		} finally {
			setSaving(false);
		}
	};
	
	if (loading) {
		return (
			<div className="flex h-screen items-center justify-center">
				<p className="text-muted-foreground">Loading document...</p>
			</div>
		);
	}
	
	if (!document) {
		return (
			<div className="flex h-screen items-center justify-center">
				<div className="text-center">
					<p className="text-muted-foreground mb-4">Document not found.</p>
					<Button onClick={() => router.push("/lyre")}>
						Back to Lyre
					</Button>
				</div>
			</div>
		);
	}
	
	return (
		<div className="flex h-screen flex-col">
			{/* Header */}
			<header className="flex items-center gap-4 border-b px-6 py-4">
				<Button
					variant="ghost"
					size="icon"
					onClick={() => router.push("/lyre")}
				>
					<ArrowLeft className="size-4" />
				</Button>
				<div className="flex-1">
					<h1 className="text-lg font-medium">Lyric Look Editor</h1>
					<p className="text-muted-foreground text-sm">
						{document.song.name}
					</p>
				</div>
				{saving && (
					<p className="text-muted-foreground text-sm">Saving...</p>
				)}
			</header>
			
			{/* Main content */}
			<div className="flex flex-1 overflow-hidden">
				{/* Preview (left side) */}
				<div className="flex flex-1 items-center justify-center bg-black p-8">
					<div className="text-center">
						<div
							className="text-4xl font-bold"
							style={{
								color: document.look.color,
								fontFamily: `"${document.look.fontFamily}", Arial, sans-serif`,
								WebkitTextStroke: `${document.look.outlineWidth}px ${document.look.outlineColor}`,
								paintOrder: "stroke fill",
							}}
						>
							{document.words.slice(0, document.look.displayMode === "words" ? (document.look.wordsPerDisplay || 1) : document.words.length)
								.map(w => w.text)
								.join(" ")}
						</div>
						<p className="text-muted-foreground mt-4 text-sm">
							Preview of first lyric group
						</p>
					</div>
				</div>
				
				{/* Editor (right side) */}
				<div className="w-96">
					<LyreLookEditor
						document={document}
						onUpdate={handleUpdate}
					/>
				</div>
			</div>
		</div>
	);
}
