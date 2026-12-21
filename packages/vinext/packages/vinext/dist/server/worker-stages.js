import { withCacheIdentityOrigin } from "./multi-stage.js";
//#region src/server/worker-stages.ts
const PAGES_RESPONSE_STAGE_PROTOCOL_VERSION = 6;
const PAGES_RESPONSE_STAGE_POLICY_OWNER_HEADER = "x-vinext-pages-response-stage-policy-owner";
/**
* Build the cache identity of a shared Pages page dispatch: the dispatched
* request and props under `origin`, so every host that names it shares one
* entry.
*/
function createSharedPagesPageCacheIdentity(request, props, origin) {
	return {
		props: {
			...props,
			requestHost: new URL(origin).host
		},
		regenerateFromDispatch: true,
		request: new Request(withCacheIdentityOrigin(request.url, origin), {
			headers: new Headers(request.headers),
			method: request.method
		})
	};
}
function isSerializedHeaders(value) {
	return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string");
}
function isResponseStageCacheability(value) {
	if (!value || typeof value !== "object") return false;
	const cacheability = value;
	return (cacheability.probeMode === null || cacheability.probeMode === "probe" || cacheability.probeMode === "identity") && (cacheability.policyHeaders === null || Array.isArray(cacheability.policyHeaders) && cacheability.policyHeaders.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string")) && (cacheability.representation === void 0 || cacheability.representation === "app-route" || cacheability.representation === "html" || cacheability.representation === "pages-data" || cacheability.representation === "rsc-full" || cacheability.representation === "rsc-loading-shell") && typeof cacheability.resolvedRoutePathname === "string" && cacheability.resolvedRoutePathname.startsWith("/");
}
function isPagesResponseStageProps(value) {
	if (!value || typeof value !== "object") return false;
	const props = value;
	if (props.protocolVersion !== 6 || props.buildId !== null && typeof props.buildId !== "string" || !isResponseStageCacheability(props.cacheability) || typeof props.requestHost !== "string" || props.requestHost.length === 0 || props.stagedHeaders !== null && !isSerializedHeaders(props.stagedHeaders)) return false;
	if (props.kind === "pages-api") return typeof props.apiUrl === "string";
	if (props.kind === "pages-prerender-discovery") return true;
	if (props.kind !== "pages-page" || typeof props.resolvedUrl !== "string" || typeof props.sharedAcrossHosts !== "boolean") return false;
	if (props.renderOptions === null) return true;
	if (!props.renderOptions || typeof props.renderOptions !== "object") return false;
	const options = props.renderOptions;
	return (options.isDataReq === void 0 || typeof options.isDataReq === "boolean") && (options.renderErrorPageOnMiss === void 0 || typeof options.renderErrorPageOnMiss === "boolean") && (options.originalUrl === void 0 || typeof options.originalUrl === "string");
}
//#endregion
export { PAGES_RESPONSE_STAGE_POLICY_OWNER_HEADER, PAGES_RESPONSE_STAGE_PROTOCOL_VERSION, createSharedPagesPageCacheIdentity, isPagesResponseStageProps };
