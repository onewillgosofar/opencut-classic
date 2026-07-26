import { NextResponse } from "next/server";
import { createRenderJob } from "@/lyricslop/render/server";
import { isLyricslopTemplateManifest } from "@/lyricslop/render/contracts";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isVideoFile(value: FormDataEntryValue | null): value is File {
	return value instanceof File && value.size > 0;
}

function isPublicHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		const host = url.hostname.toLowerCase();
		const localHosts = new Set(["localhost", "0.0.0.0", "::1"]);
		return (
			(url.protocol === "https:" || url.protocol === "http:") &&
			!localHosts.has(host) &&
			!host.startsWith("127.") &&
			!host.startsWith("10.") &&
			!host.startsWith("192.168.")
		);
	} catch {
		return false;
	}
}

export async function POST(request: Request) {
	try {
		if (!isLoopbackRequest({ request })) {
			return NextResponse.json(
				{ error: "The local renderer only accepts loopback requests." },
				{ status: 403 },
			);
		}
		const formData = await request.formData();
		const rawManifest = formData.get("manifest");
		if (typeof rawManifest !== "string") {
			return NextResponse.json(
				{ error: "Missing locked template." },
				{ status: 400 },
			);
		}
		const manifest: unknown = JSON.parse(rawManifest);
		if (!isLyricslopTemplateManifest(manifest)) {
			return NextResponse.json(
				{ error: "Invalid Lyricslop template." },
				{ status: 400 },
			);
		}
		const mediaFiles = [...formData.entries()].flatMap(([key, value]) => {
			if (!key.startsWith("template-media:") || !isVideoFile(value)) return [];
			return [{ id: key.slice("template-media:".length), file: value }];
		});
		const footageValue = formData.get("footage");
		const sourceUrlValue = formData.get("sourceUrl");
		const sourceUrl =
			typeof sourceUrlValue === "string" ? sourceUrlValue.trim() : "";
		if (!isVideoFile(footageValue) && !isPublicHttpUrl(sourceUrl)) {
			return NextResponse.json(
				{ error: "Add a local video file or a valid public URL." },
				{ status: 400 },
			);
		}
		const job = await createRenderJob({
			manifest,
			mediaFiles,
			footage: isVideoFile(footageValue) ? footageValue : null,
			sourceUrl: isVideoFile(footageValue) ? null : sourceUrl,
			origin: new URL(request.url).origin,
		});
		return NextResponse.json(job, { status: 202 });
	} catch (error) {
		return NextResponse.json(
			{
				error:
					error instanceof Error
						? error.message
						: "Could not create render job.",
			},
			{ status: 500 },
		);
	}
}
