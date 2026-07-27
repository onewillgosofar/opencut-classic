import { NextResponse } from "next/server";
import { monidScoutProvider } from "@/lyricslop/collections/scout";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	try {
		if (!isLoopbackRequest({ request })) {
			return NextResponse.json({ error: "The local scout only accepts loopback requests." }, { status: 403 });
		}
		const body: unknown = await request.json();
		if (!body || typeof body !== "object") throw new Error("Invalid scout request.");
		const input = body as { collectionId?: unknown; brief?: unknown };
		if (typeof input.collectionId !== "string" || !input.brief || typeof input.brief !== "object") {
			throw new Error("A collection and brief are required.");
		}
		const candidates = await monidScoutProvider.scout({
			collectionId: input.collectionId,
			brief: input.brief as Parameters<typeof monidScoutProvider.scout>[0]["brief"],
		});
		return NextResponse.json({ candidates });
	} catch (error) {
		return NextResponse.json(
			{ error: error instanceof Error ? error.message : "The scout could not run." },
			{ status: 400 },
		);
	}
}
