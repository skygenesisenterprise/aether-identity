import { MIDDLEWARE_SET_COOKIE_HEADER } from "../utils/protocol-headers.js";
import "./headers.js";
//#region src/server/edge-api-runtime.ts
function isEdgeApiRuntime(runtime) {
	return runtime === "edge" || runtime === "experimental-edge";
}
const NODE_EDGE_RESPONSE_FORBIDDEN_HEADERS = [
	"content-length",
	"content-encoding",
	"transfer-encoding"
];
/**
* Remove wire-level body headers after Node's fetch implementation has decoded
* an Edge API response. Next.js applies the same boundary in its edge sandbox.
*
* Workers otherwise keep the original response untouched: workerd preserves
* the encoded body/header pair and can stream it directly to the client.
*
* Both runtimes drop `x-middleware-set-cookie`, the internal copy of the
* cookies that `NextResponse.cookies` keeps for middleware. Next.js's
* send-response never writes it to the client.
*/
function finalizeEdgeApiResponse(response, runtime) {
	if (runtime === "worker") {
		if (!response.headers.has("x-middleware-set-cookie")) return response;
		try {
			response.headers.delete(MIDDLEWARE_SET_COOKIE_HEADER);
			return response;
		} catch {
			const copy = new Response(response.body, response);
			copy.headers.delete(MIDDLEWARE_SET_COOKIE_HEADER);
			return copy;
		}
	}
	const headers = new Headers(response.headers);
	let changed = headers.has(MIDDLEWARE_SET_COOKIE_HEADER);
	headers.delete(MIDDLEWARE_SET_COOKIE_HEADER);
	for (const name of NODE_EDGE_RESPONSE_FORBIDDEN_HEADERS) {
		if (!headers.has(name)) continue;
		headers.delete(name);
		changed = true;
	}
	if (!changed) return response;
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
//#endregion
export { finalizeEdgeApiResponse, isEdgeApiRuntime };
