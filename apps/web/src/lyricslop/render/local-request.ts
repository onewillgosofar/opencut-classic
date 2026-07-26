/** The local renderer intentionally serves jobs only through the Mac's loopback host. */
export function isLoopbackRequest({ request }: { request: Request }): boolean {
	const hostname = new URL(request.url).hostname.toLowerCase();
	return (
		hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
	);
}
