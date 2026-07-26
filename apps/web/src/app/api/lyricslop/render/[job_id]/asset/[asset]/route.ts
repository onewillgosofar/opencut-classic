import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { getRenderFile } from "@/lyricslop/render/server";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentType({ asset, file }: { asset: string; file: string }) {
	if (asset === "song")
		return file.endsWith(".wav") ? "audio/wav" : "audio/mpeg";
	if (file.endsWith(".webm")) return "video/webm";
	if (file.endsWith(".mov")) return "video/quicktime";
	return "video/mp4";
}

export async function GET(
	...[request, { params }]: [
		Request,
		{ params: Promise<{ job_id: string; asset: string }> },
	]
) {
	if (!isLoopbackRequest({ request })) {
		return NextResponse.json(
			{ error: "The local renderer only accepts loopback requests." },
			{ status: 403 },
		);
	}
	const { job_id: id, asset } = await params;
	if (asset !== "footage" && asset !== "song") {
		return NextResponse.json(
			{ error: "Unknown render asset." },
			{ status: 404 },
		);
	}
	const file = getRenderFile({ id, key: asset });
	if (!file)
		return NextResponse.json(
			{ error: "Render asset not found." },
			{ status: 404 },
		);
	return new NextResponse(await readFile(file), {
		headers: {
			"Cache-Control": "no-store",
			"Content-Type": contentType({ asset, file }),
		},
	});
}
