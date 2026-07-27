"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clapperboard, FolderPlus, Layers3, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listLockedTemplates } from "@/lyricslop/render/storage";
import type { LockedTemplateRecord } from "@/lyricslop/render/contracts";
import { createCollection, type LyricCollection } from "./contracts";
import { listCollections, removeCollection, saveCollection } from "./storage";

export function CollectionLibrary() {
	const [templates, setTemplates] = useState<LockedTemplateRecord[]>([]);
	const [collections, setCollections] = useState<LyricCollection[]>([]);
	const [templateId, setTemplateId] = useState("");
	const [name, setName] = useState("");
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		void Promise.all([Promise.resolve(listLockedTemplates()), listCollections()]).then(([locked, saved]) => {
			setTemplates(locked);
			setCollections(saved);
			setTemplateId(locked[0]?.id ?? "");
			setLoading(false);
		});
	}, []);

	const create = async () => {
		const template = templates.find((candidate) => candidate.id === templateId);
		if (!template) {
			toast.error("Lock a Lyricslop template before starting a collection.");
			return;
		}
		const collection = createCollection({ name, template });
		await saveCollection(collection);
		setCollections((current) => [collection, ...current]);
		setName("");
		toast.success("Collection created locally.");
	};

	const remove = async (collection: LyricCollection) => {
		if (!window.confirm(`Delete “${collection.name}” from this browser? Local batch files are kept for safety.`)) return;
		await removeCollection(collection.id);
		setCollections((current) => current.filter((candidate) => candidate.id !== collection.id));
	};

	return (
		<main className="min-h-screen bg-background text-foreground">
			<div className="mx-auto max-w-7xl px-5 py-7 sm:px-8">
				<header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
					<div className="flex items-center gap-3">
						<div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Layers3 className="size-5" /></div>
						<div><p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">Lyricslop</p><h1 className="text-xl font-semibold">Collections</h1></div>
					</div>
					<Button asChild variant="outline"><Link href="/create">Back to Quick Create</Link></Button>
				</header>

				<section className="mt-8 rounded-xl border p-5">
					<div className="flex items-start gap-3"><FolderPlus className="mt-0.5 size-5 text-primary" /><div><h2 className="font-semibold">New batch collection</h2><p className="mt-1 text-sm text-muted-foreground">One immutable template, then scout and approve public clips before rendering.</p></div></div>
					<div className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
						<Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Collection name" disabled={loading || templates.length === 0} />
						<select className="h-10 rounded-md border bg-background px-3 text-sm" value={templateId} onChange={(event) => setTemplateId(event.target.value)} disabled={loading || templates.length === 0}>
							{templates.map((template) => <option key={template.id} value={template.id}>{template.manifest.template.name}</option>)}
						</select>
						<Button onClick={() => void create()} disabled={loading || templates.length === 0}>Create collection</Button>
					</div>
					{!loading && templates.length === 0 ? <p className="mt-3 text-sm text-amber-500">Lock a template in Studio first, then come back here.</p> : null}
				</section>

				<section className="mt-8">
					<h2 className="text-sm font-medium text-muted-foreground uppercase">Your collections</h2>
					<div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{collections.map((collection) => <article key={collection.id} className="group rounded-xl border p-4"><div className="flex items-start justify-between gap-3"><Clapperboard className="size-5 text-primary" /><Button variant="ghost" size="icon" className="text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive" onClick={() => void remove(collection)} aria-label={`Delete ${collection.name}`}><Trash2 className="size-4" /></Button></div><h3 className="mt-4 font-medium">{collection.name}</h3><p className="mt-1 truncate text-sm text-muted-foreground">{collection.template.manifest.template.name}</p><p className="mt-3 text-xs text-muted-foreground">{collection.candidates.filter((candidate) => candidate.status === "approved").length} approved · {collection.batches.length} batches</p><Button asChild className="mt-4 w-full" variant="outline"><Link href={`/collections/${collection.id}`}>Open collection</Link></Button></article>)}
						{!loading && collections.length === 0 ? <p className="text-sm text-muted-foreground">No collection yet.</p> : null}
					</div>
				</section>
			</div>
		</main>
	);
}
