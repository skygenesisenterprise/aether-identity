import { NEXT_ROUTER_PREFETCH_HEADER, NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, NEXT_ROUTER_STATE_TREE_HEADER, NEXT_URL_HEADER, VINEXT_INTERCEPTION_CONTEXT_HEADER, VINEXT_INTERCEPTION_ID_HEADER, VINEXT_MOUNTED_SLOTS_HEADER, VINEXT_RSC_RENDER_MODE_HEADER, VINEXT_RSC_STATE_FINGERPRINT_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { NEXTJS_DEPLOYMENT_ID_HEADER, VINEXT_MOUNTED_LAYOUTS_HEADER } from "./headers.js";
import { APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL, parseAppRscRenderMode } from "./app-rsc-render-mode.js";
import { fnv1a64 } from "../utils/hash.js";
import { applyDeploymentIdHeader, getDeploymentId } from "../utils/deployment-id.js";
import { createAppRscStateFingerprint } from "./app-rsc-state-fingerprint.js";
//#region src/server/app-rsc-cache-busting.ts
/**
* RSC cache-busting hashes cover the headers that make an RSC payload vary.
* Client-side variant headers must survive transit through CDNs and reverse
* proxies; stripping them changes the server hash and turns stale URLs into
* repeated canonicalization redirects.
*/
const VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM = "_rsc";
const VINEXT_RSC_BUILD_ID_HEADER = "X-Vinext-RSC-Build-Id";
const VINEXT_RSC_COMPATIBILITY_ID_HEADER = "X-Vinext-RSC-Compatibility-Id";
const VINEXT_RSC_CONTENT_TYPE = "text/x-component";
const CACHE_BUSTING_DIGEST_BYTES = 12;
const textEncoder = new TextEncoder();
function encodeBase64Url(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function serializeHeaderValue(value) {
	if (value === null) return "0";
	if (value === "0") return "\\0";
	return value.replaceAll("\\", "\\\\").replaceAll(",", "\\,");
}
function normalizeCompatibilityId(value) {
	return value && value.length > 0 ? value : null;
}
function getVinextRscCompatibilityId() {
	return normalizeCompatibilityId(process.env.__VINEXT_RSC_COMPATIBILITY_ID);
}
function getVinextRscBuildId() {
	return normalizeCompatibilityId(process.env.__VINEXT_RSC_BUILD_IDENTITY);
}
function applyRscCompatibilityIdHeader(headers, compatibilityId = getVinextRscCompatibilityId(), buildId = getVinextRscBuildId()) {
	const normalized = normalizeCompatibilityId(compatibilityId);
	if (normalized) headers.set(VINEXT_RSC_COMPATIBILITY_ID_HEADER, normalized);
	else headers.delete(VINEXT_RSC_COMPATIBILITY_ID_HEADER);
	const normalizedBuildId = normalizeCompatibilityId(buildId);
	if (normalizedBuildId) headers.set(VINEXT_RSC_BUILD_ID_HEADER, normalizedBuildId);
	else headers.delete(VINEXT_RSC_BUILD_ID_HEADER);
}
function applyRscDeploymentIdHeader(headers) {
	const deploymentId = getDeploymentId();
	if (deploymentId) headers.set(NEXTJS_DEPLOYMENT_ID_HEADER, deploymentId);
	else headers.delete(NEXTJS_DEPLOYMENT_ID_HEADER);
}
function isRscCompatibilityIdCompatible(responseCompatibilityId, clientCompatibilityId = getVinextRscCompatibilityId()) {
	const normalizedResponseCompatibilityId = normalizeCompatibilityId(responseCompatibilityId);
	const normalizedClientCompatibilityId = normalizeCompatibilityId(clientCompatibilityId);
	return normalizedClientCompatibilityId === null || normalizedResponseCompatibilityId !== null && normalizedResponseCompatibilityId === normalizedClientCompatibilityId;
}
function resolveHardNavigationTargetFromRscResponse(responseUrl, currentHref, origin) {
	if (!responseUrl) return currentHref;
	const parsed = new URL(responseUrl, origin);
	stripRscCacheBustingSearchParam(parsed);
	const origUrl = new URL(currentHref, origin);
	let pathname = parsed.pathname;
	if (origUrl.pathname.length > 1 && origUrl.pathname.endsWith("/") && !pathname.endsWith("/")) pathname += "/";
	let hardNavigationTarget = toPathAbsolutePathname(pathname) + parsed.search;
	if (origUrl.hash) hardNavigationTarget += origUrl.hash;
	return hardNavigationTarget;
}
function resolveRscCompatibilityNavigationDecision(options) {
	if (isRscCompatibilityIdCompatible(options.responseCompatibilityId, options.clientCompatibilityId)) return { kind: "compatible" };
	return {
		hardNavigationTarget: resolveHardNavigationTargetFromRscResponse(options.responseUrl, options.currentHref, options.origin),
		kind: "hard-navigate"
	};
}
function normalizeRenderModeHeaderValue(value) {
	const renderMode = parseAppRscRenderMode(value);
	return renderMode === "navigation" ? null : renderMode;
}
function createCacheBustingInput(headers) {
	const values = [
		headers.get(NEXT_ROUTER_PREFETCH_HEADER),
		headers.get(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER),
		headers.get(NEXT_ROUTER_STATE_TREE_HEADER),
		headers.get(NEXT_URL_HEADER),
		headers.get(VINEXT_INTERCEPTION_CONTEXT_HEADER),
		headers.get(VINEXT_INTERCEPTION_ID_HEADER),
		headers.get(VINEXT_MOUNTED_SLOTS_HEADER),
		normalizeRenderModeHeaderValue(headers.get(VINEXT_RSC_RENDER_MODE_HEADER))
	];
	const stateFingerprint = headers.get(VINEXT_RSC_STATE_FINGERPRINT_HEADER);
	if (stateFingerprint !== null) values.push(stateFingerprint);
	if (values.every((value) => value === null)) return null;
	return values.map(serializeHeaderValue).join(",");
}
async function sha256CacheBustingHash(input) {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) return fnv1a64(input);
	const digest = await subtle.digest("SHA-256", textEncoder.encode(input));
	return encodeBase64Url(new Uint8Array(digest).subarray(0, CACHE_BUSTING_DIGEST_BYTES));
}
function computeLegacyRscCacheBustingSearchParam(headers) {
	const input = createCacheBustingInput(headers);
	return input === null ? "" : fnv1a64(input);
}
function getSearchPairsWithoutRscCacheBusting(url) {
	return (url.search.startsWith("?") ? url.search.slice(1) : url.search).split("&").filter((pair) => pair.length > 0 && !isRscCacheBustingSearchPair(pair));
}
function isRscCacheBustingSearchPair(pair) {
	const separatorIndex = pair.indexOf("=");
	const rawKey = separatorIndex === -1 ? pair : pair.slice(0, separatorIndex);
	try {
		return decodeURIComponent(rawKey.replaceAll("+", " ")) === VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM;
	} catch {
		return rawKey === VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM;
	}
}
/**
* Detect the internal RSC cache-busting search param using the same
* encoding-aware matching as `stripRscCacheBustingSearchParam`
* (`isRscCacheBustingSearchPair`). The two share a single matcher so a guard
* built on this helper and the stripper can never disagree on which pairs
* count as `_rsc`, including encoded-key edge cases like `%5Frsc`.
*/
function hasRscCacheBustingSearchParam(url) {
	return (url.search.startsWith("?") ? url.search.slice(1) : url.search).split("&").some((pair) => pair.length > 0 && isRscCacheBustingSearchPair(pair));
}
async function computeRscCacheBustingSearchParam(headers) {
	const input = createCacheBustingInput(headers);
	if (input === null) return "";
	return sha256CacheBustingHash(input);
}
function setRscCacheBustingSearchParam(url, hash) {
	const pairs = getSearchPairsWithoutRscCacheBusting(url);
	pairs.push(hash.length > 0 ? `${VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM}=${hash}` : VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM);
	url.search = `?${pairs.join("&")}`;
}
function stripRscCacheBustingSearchParam(url) {
	const pairs = getSearchPairsWithoutRscCacheBusting(url);
	url.search = pairs.length > 0 ? `?${pairs.join("&")}` : "";
}
/**
* Reduce a URL's query to the one `_rsc` value that selects its representation.
* For RSC requests that is the value `resolveInvalidRscCacheBustingRequest`
* validated (the first pair), re-serialized; ignored duplicates and encodings
* are dropped. Other requests keep no `_rsc`, because it selects nothing there.
*/
function keepOnlyValidatedRscCacheBustingSearchParam(url, isRscRequest) {
	const hash = isRscRequest ? url.searchParams.get(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM) : null;
	url.search = "";
	if (hash !== null) setRscCacheBustingSearchParam(url, hash);
}
function createCanonicalRscRequestHeaders(deploymentId = getDeploymentId()) {
	const headers = new Headers({
		Accept: VINEXT_RSC_CONTENT_TYPE,
		["RSC"]: "1"
	});
	applyDeploymentIdHeader(headers, deploymentId ?? void 0);
	return headers;
}
/** Headers for the deterministic loading-boundary prefetch representation. */
function createCanonicalLoadingShellRscRequestHeaders(deploymentId = getDeploymentId()) {
	const headers = createCanonicalRscRequestHeaders(deploymentId);
	headers.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
	headers.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "1");
	headers.set(VINEXT_RSC_RENDER_MODE_HEADER, APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL);
	return headers;
}
function createRscRequestHeaders(options = {}) {
	const headers = createCanonicalRscRequestHeaders(options.deploymentId);
	if (options.prefetchRouterState) {
		if (options.includePrefetchHeader !== false) headers.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
		headers.set(NEXT_ROUTER_STATE_TREE_HEADER, encodeURIComponent(JSON.stringify(options.prefetchRouterState)));
	}
	const routerState = options.routerState ?? options.prefetchRouterState;
	if (routerState) headers.set(VINEXT_RSC_STATE_FINGERPRINT_HEADER, createAppRscStateFingerprint(routerState));
	if (options.nextUrl) headers.set(NEXT_URL_HEADER, options.nextUrl);
	if (process.env.__NEXT_TEST_MODE && options.fetchPriority) headers.set("Next-Test-Fetch-Priority", options.fetchPriority);
	if (options.interceptionContext !== void 0 && options.interceptionContext !== null) headers.set(VINEXT_INTERCEPTION_CONTEXT_HEADER, options.interceptionContext);
	if (options.interceptionId !== void 0 && options.interceptionId !== null) headers.set(VINEXT_INTERCEPTION_ID_HEADER, options.interceptionId);
	if (options.mountedSlotsHeader !== void 0 && options.mountedSlotsHeader !== null) headers.set(VINEXT_MOUNTED_SLOTS_HEADER, options.mountedSlotsHeader);
	if (options.mountedLayoutsHeader !== void 0 && options.mountedLayoutsHeader !== null) headers.set(VINEXT_MOUNTED_LAYOUTS_HEADER, options.mountedLayoutsHeader);
	const renderMode = options.renderMode ?? "navigation";
	if (renderMode !== "navigation") headers.set(VINEXT_RSC_RENDER_MODE_HEADER, renderMode);
	return headers;
}
/**
* Convert a full, non-contextual navigation request to the definitive ISR RSC
* variant. Partial/intercepted/mounted-slot payloads remain contextual because
* their bytes can legitimately differ from the destination's full route.
*/
function canonicalizePrewarmableRscRequestHeaders(headers) {
	if (headers.has("X-Vinext-Rsc-Render-Mode") || headers.has("X-Vinext-Interception-Context") || headers.has("X-Vinext-Interception-Id") || headers.has("X-Vinext-Mounted-Slots")) return false;
	headers.delete(NEXT_ROUTER_PREFETCH_HEADER);
	headers.delete(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER);
	headers.delete(NEXT_ROUTER_STATE_TREE_HEADER);
	headers.delete(NEXT_URL_HEADER);
	headers.delete(VINEXT_MOUNTED_LAYOUTS_HEADER);
	headers.delete(VINEXT_RSC_STATE_FINGERPRINT_HEADER);
	return true;
}
/**
* Convert a search-param shell prefetch to the canonical navigation of its
* page. The shell renders the page with an empty query (app-page-dispatch.ts),
* which is what the query-free navigation renders, as Next.js's static
* prefetch of a page segment never varies on search params. The caller drops
* the query from the URL.
*/
function canonicalizeDynamicShellRscRequestHeaders(headers) {
	if (headers.get("X-Vinext-Rsc-Render-Mode") !== "prefetch-dynamic-shell" || headers.has("X-Vinext-Interception-Context") || headers.has("X-Vinext-Interception-Id") || headers.has("X-Vinext-Mounted-Slots")) return false;
	headers.delete(VINEXT_RSC_RENDER_MODE_HEADER);
	return canonicalizePrewarmableRscRequestHeaders(headers);
}
/**
* Convert an ordinary loading-boundary prefetch to the shared loading-shell
* variant. The payload is selected by the three retained mode headers; visible
* router state is transport context and must not fragment the shared response.
*/
function canonicalizeLoadingShellRscRequestHeaders(headers) {
	if (headers.get("X-Vinext-Rsc-Render-Mode") !== "prefetch-loading-shell" || headers.has("X-Vinext-Interception-Context") || headers.has("X-Vinext-Interception-Id") || headers.has("X-Vinext-Mounted-Slots")) return false;
	headers.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
	headers.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "1");
	headers.delete(NEXT_ROUTER_STATE_TREE_HEADER);
	headers.delete(NEXT_URL_HEADER);
	headers.delete(VINEXT_MOUNTED_LAYOUTS_HEADER);
	headers.delete(VINEXT_RSC_STATE_FINGERPRINT_HEADER);
	return true;
}
const RSC_REQUEST_URL_BASE = "http://vinext.local";
/**
* Callers pass a path (usually a parsed URL's pathname + search) or an
* absolute URL. A pathname can begin with "//", and resolving that as a
* relative reference would read its first segment as a host, so a path is
* appended to the base instead of resolved against it.
*/
function parseRscRequestPath(href) {
	const hashIndex = href.indexOf("#");
	const beforeHash = hashIndex === -1 ? href : href.slice(0, hashIndex);
	if (beforeHash.startsWith("/") || beforeHash.startsWith("\\")) return new URL(`${RSC_REQUEST_URL_BASE}${beforeHash}`);
	return new URL(beforeHash, RSC_REQUEST_URL_BASE);
}
/**
* A pathname as the start of a path-absolute reference. One that begins with
* "//" would serialize as a protocol-relative URL naming another host, so it
* keeps a "/." prefix, as the WHATWG URL serializer does. URL resolution drops
* the dot segment, so the reference still targets the same pathname on the
* origin it is resolved against.
*/
function toPathAbsolutePathname(pathname) {
	return pathname.startsWith("//") ? `/.${pathname}` : pathname;
}
/**
* Serialize the path-absolute reference callers fetch against the app origin.
* A "//" pathname keeps its "/." prefix so the request still targets the same
* pathname on the app origin, as Next.js's full-URL fetch does.
*/
function formatRscRequestPath(url) {
	return `${toPathAbsolutePathname(url.pathname)}${url.search}`;
}
async function createRscRequestUrl(href, headers) {
	const url = parseRscRequestPath(href);
	if (typeof window !== "undefined" && process.env.NODE_ENV === "production" && process.env.__NEXT_CONFIG_OUTPUT === "export") {
		const basePath = process.env.__NEXT_ROUTER_BASEPATH ?? "";
		const isBasePathRoot = basePath !== "" && url.pathname === basePath;
		if (url.pathname.endsWith("/")) url.pathname += "index.txt";
		else url.pathname += isBasePathRoot ? "/index.txt" : ".txt";
		return formatRscRequestPath(url);
	}
	setRscCacheBustingSearchParam(url, await computeRscCacheBustingSearchParam(headers));
	return formatRscRequestPath(url);
}
/** Build the definitive full-route RSC URL shared by prefetch and navigation. */
function createCanonicalRscRequestUrl(href) {
	const url = parseRscRequestPath(href);
	setRscCacheBustingSearchParam(url, "");
	return formatRscRequestPath(url);
}
function createServerActionRequestUrl(href) {
	return formatRscRequestPath(parseRscRequestPath(href));
}
async function createRscRedirectLocation(location, request) {
	const requestUrl = new URL(request.url);
	const destinationUrl = new URL(location, requestUrl);
	if (destinationUrl.origin !== requestUrl.origin) return destinationUrl.toString();
	const rscPath = await createRscRequestUrl(`${destinationUrl.pathname}${destinationUrl.search}`, request.headers);
	return `${destinationUrl.origin}${rscPath}`;
}
async function resolveInvalidRscCacheBustingRequest(options) {
	if (!options.isRscRequest || options.request.method !== "GET" && options.request.method !== "HEAD") return null;
	const url = new URL(options.request.url);
	const actualHash = url.searchParams.get(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM);
	const expectedHash = await computeRscCacheBustingSearchParam(options.request.headers);
	if (actualHash !== null && (actualHash === expectedHash || actualHash === computeLegacyRscCacheBustingSearchParam(options.request.headers))) return null;
	setRscCacheBustingSearchParam(url, expectedHash);
	return new Response(null, {
		status: 307,
		headers: { Location: formatRscRequestPath(url) }
	});
}
//#endregion
export { VINEXT_RSC_BUILD_ID_HEADER, VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM, VINEXT_RSC_COMPATIBILITY_ID_HEADER, VINEXT_RSC_CONTENT_TYPE, VINEXT_RSC_RENDER_MODE_HEADER, VINEXT_RSC_VARY_HEADER, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader, canonicalizeDynamicShellRscRequestHeaders, canonicalizeLoadingShellRscRequestHeaders, canonicalizePrewarmableRscRequestHeaders, computeRscCacheBustingSearchParam, createCanonicalLoadingShellRscRequestHeaders, createCanonicalRscRequestHeaders, createCanonicalRscRequestUrl, createRscRedirectLocation, createRscRequestHeaders, createRscRequestUrl, createServerActionRequestUrl, formatRscRequestPath, getVinextRscCompatibilityId, hasRscCacheBustingSearchParam, isRscCompatibilityIdCompatible, keepOnlyValidatedRscCacheBustingSearchParam, parseRscRequestPath, resolveHardNavigationTargetFromRscResponse, resolveInvalidRscCacheBustingRequest, resolveRscCompatibilityNavigationDecision, setRscCacheBustingSearchParam, stripRscCacheBustingSearchParam, toPathAbsolutePathname };
