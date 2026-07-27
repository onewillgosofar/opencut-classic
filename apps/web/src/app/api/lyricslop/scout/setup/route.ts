import { NextResponse } from "next/server";
import { monidScoutProvider } from "@/lyricslop/collections/scout";
import { isLoopbackRequest } from "@/lyricslop/render/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	if (!isLoopbackRequest({ request })) {
		return NextResponse.json({ error: "The local scout only accepts loopback requests." }, { status: 403 });
	}
	return NextResponse.json(monidScoutProvider.getSetup());
}
