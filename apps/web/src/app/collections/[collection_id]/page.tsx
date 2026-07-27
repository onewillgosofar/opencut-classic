import { CollectionWorkspace } from "@/lyricslop/collections/collection-workspace";

export default async function CollectionPage({ params }: { params: Promise<{ collection_id: string }> }) {
	return <CollectionWorkspace collectionId={(await params).collection_id} />;
}
