import { NEXTJS_CACHE_HEADER, VINEXT_CACHE_HEADER } from "vinext/internal/server/headers";
//#region src/cache/browser-cache-policy.ts
const CLOUDFLARE_EDGE_POLICY_HEADER = "Cloudflare-CDN-Cache-Control";
const SHARED_RESPONSE_STAGE_HEADER = "x-vinext-cloudflare-shared-response-stage";
const PRIVATE_RESPONSE_HEADERS = /* @__PURE__ */ new Set([
	SHARED_RESPONSE_STAGE_HEADER,
	CLOUDFLARE_EDGE_POLICY_HEADER.toLowerCase(),
	"cdn-cache-control",
	"cache-tag",
	VINEXT_CACHE_HEADER.toLowerCase(),
	NEXTJS_CACHE_HEADER.toLowerCase()
]);
function finalizeGatewayResponse(response, sharedResponses, cacheStatusHeader = "CF-Cache-Status") {
	const provenance = response.headers.get(SHARED_RESPONSE_STAGE_HEADER);
	const sharedResponse = provenance === null ? void 0 : sharedResponses.get(provenance);
	const usedSharedResponseStage = sharedResponse !== void 0;
	const sharedResponseStageCollision = provenance !== null && !usedSharedResponseStage;
	if (!response.headers.has(CLOUDFLARE_EDGE_POLICY_HEADER) && !usedSharedResponseStage && !sharedResponseStageCollision) return response;
	const headers = new Headers(response.headers);
	headers.delete(SHARED_RESPONSE_STAGE_HEADER);
	headers.delete(CLOUDFLARE_EDGE_POLICY_HEADER);
	if (usedSharedResponseStage || sharedResponseStageCollision) {
		for (const name of PRIVATE_RESPONSE_HEADERS) headers.delete(name);
		if (sharedResponseStageCollision) headers.set("Cache-Control", "no-store");
		else if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, max-age=0, must-revalidate");
	}
	const cacheStatus = sharedResponse?.headers.get(cacheStatusHeader);
	if (cacheStatus) {
		headers.set(VINEXT_CACHE_HEADER, cacheStatus);
		headers.set(NEXTJS_CACHE_HEADER, cacheStatus);
	}
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
//#endregion
export { SHARED_RESPONSE_STAGE_HEADER, finalizeGatewayResponse };
