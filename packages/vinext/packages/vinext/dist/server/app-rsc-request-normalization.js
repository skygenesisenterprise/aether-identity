import { hasBasePath, stripBasePath } from "../utils/base-path.js";
import { NEXT_ROUTER_STATE_TREE_HEADER, NEXT_URL_HEADER, VINEXT_INTERCEPTION_CONTEXT_HEADER, VINEXT_INTERCEPTION_ID_HEADER, VINEXT_MOUNTED_SLOTS_HEADER, VINEXT_RSC_RENDER_MODE_HEADER } from "./app-rsc-vary.js";
import "./headers.js";
import { badRequestResponse, notFoundResponse } from "./http-error-responses.js";
import { guardProtocolRelativeUrl } from "./request-pipeline.js";
import { assetPrefixPathname, isNextStaticPath } from "../utils/asset-prefix.js";
import { normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { normalizePath } from "./normalize-path.js";
import { normalizeMountedSlotsHeader } from "./app-mounted-slots-header.js";
import { APP_RSC_RENDER_MODE_NAVIGATION, APP_RSC_RENDER_MODE_PREFETCH_EMPTY, APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL, parseAppRscRenderMode } from "./app-rsc-render-mode.js";
import { VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM } from "./app-rsc-cache-busting.js";
import { normalizeInterceptionContextHeader } from "./app-interception-context-header.js";
//#region src/server/app-rsc-request-normalization.ts
function extractFlightRouterStatePath(value, depth = 0) {
	if (!Array.isArray(value) || value.length < 2 || depth > 64) return null;
	const rawSegment = value[0];
	const segment = Array.isArray(rawSegment) ? rawSegment[1] : rawSegment;
	if (typeof segment !== "string") return null;
	if (segment === "__DEFAULT__" || /^(?:\(\.\)|\(\.\.\)|\(\.\.\.\))/.test(segment)) return null;
	const parallelRoutes = value[1];
	if (!parallelRoutes || typeof parallelRoutes !== "object" || Array.isArray(parallelRoutes)) return null;
	let childPath = null;
	const children = Reflect.get(parallelRoutes, "children");
	if (children !== void 0) childPath = extractFlightRouterStatePath(children, depth + 1);
	if (childPath === null) for (const [key, child] of Object.entries(parallelRoutes)) {
		if (key === "children") continue;
		childPath = extractFlightRouterStatePath(child, depth + 1);
		if (childPath !== null) break;
	}
	return `/${[segment === "" || segment === "children" || segment.startsWith("__PAGE__") || segment.startsWith("(") && segment.endsWith(")") ? "" : segment.replace(/^\/+/, ""), ...childPath === null ? [] : childPath.split("/")].filter(Boolean).join("/")}`;
}
function parsePrefetchRouterState(value) {
	if (!value) return null;
	try {
		const parsed = JSON.parse(decodeURIComponent(value));
		if (Array.isArray(parsed)) {
			const pathAndSearch = extractFlightRouterStatePath(parsed);
			return pathAndSearch === null ? null : { pathAndSearch };
		}
		if (!parsed || typeof parsed !== "object") return null;
		const pathAndSearch = Reflect.get(parsed, "pathAndSearch");
		const routeId = Reflect.get(parsed, "routeId");
		if (typeof pathAndSearch !== "string" || !pathAndSearch.startsWith("/") || typeof routeId !== "string" || routeId.length === 0) return null;
		return { pathAndSearch };
	} catch {
		return null;
	}
}
function normalizeComparablePathAndSearch(value, basePath, baseUrl) {
	const parsed = new URL(value, baseUrl);
	const pathname = basePath && hasBasePath(parsed.pathname, basePath) ? stripBasePath(parsed.pathname, basePath) : parsed.pathname;
	const search = parsed.searchParams.toString();
	return `${pathname}${search ? `?${search}` : ""}`;
}
function tryNormalizeComparablePathAndSearch(value, basePath, baseUrl) {
	try {
		return normalizeComparablePathAndSearch(value, basePath, baseUrl);
	} catch {
		return null;
	}
}
/**
* Normalize an App Router RSC request.
*
* Performs all security-sensitive and compatibility-sensitive preprocessing before
* route matching. The ordering of steps is security-critical — changing it introduces
* vulnerabilities:
*
*   1. Parse URL
*   2. Protocol-relative URL guard — on the raw pathname, BEFORE normalizePath collapses
*      `//` to `/`. Literal repeated slashes / backslashes get Next.js's 308 to the
*      collapsed path; encoded leading `%2F` / `%5C` get a 404. If the guard ran after
*      normalization, `//evil.com` → `/evil.com`
*      would bypass the check and reach the trailing-slash redirector, which echoes the
*      path into a `Location` header that browsers interpret as protocol-relative.
*   3. Strict percent-decode each segment — throws on malformed sequences (→ 400). Must
*      run before basePath check so %2F-encoded slashes cannot create fake basePath prefixes.
*   4. Collapse double-slashes, resolve `.` and `..` segments (normalizePath)
*   5. basePath check + strip — 404 when pathname lacks the basePath prefix.
*      `/__vinext/` bypasses this for internal prerender endpoints.
*   6. RSC detection: `RSC: 1`, as in Next.js. A `.rsc` suffix is an ordinary
*      part of the pathname. The internal `_rsc` cache-busting query is
*      validated separately so full-route Flight responses do not share the
*      canonical HTML URL in caches that ignore Vary.
*   7. Sanitize X-Vinext-Interception-Context — strip null bytes (header injection)
*   8. Normalize x-vinext-mounted-slots — dedup and sort for canonical cache keys
*   9. Read semantic render mode for refresh/action payload rendering
*
* @returns A 400 or 404 Response for invalid or out-of-scope inputs,
*          or a NormalizedRscRequest for valid requests.
*/
function normalizeRscRequest(request, basePath, allowOutsideBasePath = false, assetPrefix = "") {
	const url = new URL(request.url);
	const protoGuard = guardProtocolRelativeUrl(url.pathname, url.search);
	if (protoGuard) return protoGuard;
	let decoded;
	try {
		decoded = normalizePathnameForRouteMatchStrict(url.pathname);
	} catch {
		return badRequestResponse();
	}
	let pathname = normalizePath(decoded);
	let requestPathname = url.pathname;
	let hadBasePath = true;
	if (basePath) {
		hadBasePath = hasBasePath(requestPathname, basePath);
		if (!hadBasePath && !pathname.startsWith("/__vinext/") && !allowOutsideBasePath && !isNextStaticPath(pathname, "", assetPrefixPathname(assetPrefix))) return notFoundResponse();
		if (hadBasePath) {
			pathname = stripBasePath(pathname, basePath);
			requestPathname = stripBasePath(requestPathname, basePath);
		}
	}
	const isRscRequest = request.headers.get("RSC") === "1";
	const interceptionContextHeader = normalizeInterceptionContextHeader(request.headers.get(VINEXT_INTERCEPTION_CONTEXT_HEADER));
	const rawInterceptionId = request.headers.get(VINEXT_INTERCEPTION_ID_HEADER);
	if (rawInterceptionId !== null && (rawInterceptionId.length > 4096 || !rawInterceptionId.startsWith("interception:"))) return badRequestResponse();
	const interceptionIdHeader = rawInterceptionId;
	const mountedSlotsHeader = normalizeMountedSlotsHeader(request.headers.get(VINEXT_MOUNTED_SLOTS_HEADER));
	let renderMode = isRscRequest ? parseAppRscRenderMode(request.headers.get(VINEXT_RSC_RENDER_MODE_HEADER)) : APP_RSC_RENDER_MODE_NAVIGATION;
	if (isRscRequest && renderMode === "navigation" && request.headers.get("Next-Router-Prefetch") === "1" && request.headers.get("Next-Router-Segment-Prefetch") === null) {
		const nextUrl = request.headers.get(NEXT_URL_HEADER);
		const routerState = parsePrefetchRouterState(request.headers.get(NEXT_ROUTER_STATE_TREE_HEADER));
		if (nextUrl && routerState) {
			const targetUrl = new URL(url);
			targetUrl.pathname = pathname;
			targetUrl.searchParams.delete(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM);
			const routerPathAndSearch = tryNormalizeComparablePathAndSearch(routerState.pathAndSearch, basePath, url);
			const nextPathAndSearch = tryNormalizeComparablePathAndSearch(nextUrl, basePath, url);
			const targetPathAndSearch = normalizeComparablePathAndSearch(targetUrl.href, basePath, url);
			if (routerPathAndSearch !== null && nextPathAndSearch !== null) renderMode = routerPathAndSearch === nextPathAndSearch && routerPathAndSearch === targetPathAndSearch ? APP_RSC_RENDER_MODE_PREFETCH_EMPTY : APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL;
		}
	}
	return {
		hadBasePath,
		url,
		pathname,
		requestPathname,
		isRscRequest,
		interceptionContextHeader,
		interceptionIdHeader,
		mountedSlotsHeader,
		renderMode
	};
}
//#endregion
export { normalizeMountedSlotsHeader, normalizeRscRequest };
