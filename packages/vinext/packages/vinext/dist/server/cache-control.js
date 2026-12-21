import { getCdnCacheAdapter, isNonCacheableCacheControl } from "../shims/cdn-cache.js";
import { recordRouteCacheabilityCdnTags } from "../shims/cacheability-classification.js";
//#region src/server/cache-control.ts
const NEVER_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";
/** The policy Next.js sends on every Server Action response. */
const SERVER_ACTION_CACHE_CONTROL = "no-cache, no-store, max-age=0, must-revalidate";
const BROWSER_REVALIDATE_CACHE_CONTROL = "public, max-age=0, must-revalidate";
const STATIC_CACHE_CONTROL = "s-maxage=31536000, stale-while-revalidate";
const STALE_REVALIDATE_CACHE_CONTROL = "s-maxage=0, stale-while-revalidate";
const NO_STORE_CACHE_CONTROL = "no-store, must-revalidate";
const SHARED_CACHE_DIRECTIVE_RE = /(?:^|,)\s*s-maxage\s*=/i;
function shouldUseNextDeployCacheControl() {
	return process.env.VINEXT_NEXT_DEPLOY_CACHE_CONTROL === "1";
}
function isSharedCacheControl(cacheControl) {
	return SHARED_CACHE_DIRECTIVE_RE.test(cacheControl);
}
/**
* Whether an existing response explicitly opted out of storage. Adapters may
* inspect the provider-specific policy headers they own; the generic fallback
* only understands the framework-owned `Cache-Control` header.
*/
function hasExplicitNonCacheableResponsePolicy(headers, baseline) {
	const policy = getCdnCacheAdapter().responsePolicy;
	if (policy) return policy.hasExplicitNonCacheablePolicy(headers, baseline);
	const cacheControl = headers.get("Cache-Control");
	return Boolean(cacheControl && cacheControl !== baseline?.get("Cache-Control") && isNonCacheableCacheControl(cacheControl));
}
/** Whether a response header controls core or the active CDN adapter. */
function isCdnResponsePolicyHeader(name) {
	return name.toLowerCase() === "cache-control" || getCdnCacheAdapter().responsePolicy?.isHeader(name) === true;
}
/** Whether a response declares any core- or adapter-owned cache policy. */
function hasCdnResponsePolicy(headers) {
	return [...headers.keys()].some(isCdnResponsePolicyHeader);
}
/** Read the effective shared-cache policy without interpreting provider headers in core. */
function readCdnResponseCacheControl(headers) {
	if (!headers) return null;
	const policy = getCdnCacheAdapter().responsePolicy;
	return policy ? policy.readCacheControl(headers) : headers.get("Cache-Control");
}
/** Name the lowercased policy header whose value `readCdnResponseCacheControl` read. */
function readCdnResponsePolicyHeaderName(headers) {
	const policy = getCdnCacheAdapter().responsePolicy;
	if (!policy) return headers.has("Cache-Control") ? "cache-control" : null;
	return policy.readCacheControlHeaderName?.(headers)?.toLowerCase() ?? null;
}
/** Ask the active adapter whether one policy header explicitly disables storage. */
function isNonCacheableCdnResponsePolicy(name, value) {
	if (name.toLowerCase() === "cache-control") return isNonCacheableCacheControl(value);
	return hasExplicitNonCacheableResponsePolicy(new Headers({ [name]: value }));
}
/** Capture only cache-policy provenance from an outer composition stage. */
function captureCdnResponsePolicyHeaders(headers) {
	const policy = new Headers();
	for (const [name, value] of headers) if (isCdnResponsePolicyHeader(name)) policy.set(name, value);
	return policy;
}
/** Capture policy values that were added above an already-transported baseline. */
function captureCdnResponsePolicyOverrides(headers, baseline) {
	const overrides = captureCdnResponsePolicyHeaders(headers);
	for (const [name, value] of overrides) if (baseline.get(name) === value) overrides.delete(name);
	return overrides;
}
/** Delegate provider-specific request routing validation to the CDN adapter. */
async function validateCdnRequest(request) {
	return await getCdnCacheAdapter().validateRequest?.(request) ?? null;
}
/**
* Route a cacheable response's headers through the active CDN cache adapter and
* apply the result to `headers`. The default adapter yields a single
* `Cache-Control` identical to `input.cacheControl` (no behavior change); edge
* adapters may instead emit provider-specific cache and invalidation headers.
*
* The adapter owns its provider-specific output: returning a value sets it,
* while returning `null` removes it. Core only clears the generic header it
* owns before applying that map.
*/
function applyCdnResponseHeaders(headers, input) {
	recordRouteCacheabilityCdnTags(input.tags);
	headers.delete("Cache-Control");
	const useNextDeployPolicy = shouldUseNextDeployCacheControl() && isSharedCacheControl(input.cacheControl);
	const map = getCdnCacheAdapter().buildResponseHeaders(useNextDeployPolicy ? {
		...input,
		cacheControl: ""
	} : input);
	for (const [name, value] of Object.entries(map)) {
		if (value === null) {
			headers.delete(name);
			continue;
		}
		if (value === "") continue;
		headers.set(name, value);
	}
	if (useNextDeployPolicy) headers.set("Cache-Control", input.browserCacheControl ?? "public, max-age=0, must-revalidate");
}
/**
* Reconcile request-stage policy composed above a reusable response artifact.
* A newly applied private policy must clear any cacheable provider headers that
* belonged to the inner artifact before the final response leaves the gateway.
* `outerPolicyHeaders` contains only policy set by the uncached request stage,
* so an identical inner value cannot hide explicit outer provenance.
*/
function reconcileCdnResponseHeadersAfterOuterPolicy(headers, outerPolicyHeaders) {
	if (headers.has("set-cookie")) {
		applyCdnResponseHeaders(headers, { cacheControl: NO_STORE_CACHE_CONTROL });
		return;
	}
	const cacheControl = outerPolicyHeaders.get("cache-control");
	if (cacheControl !== null) headers.set("Cache-Control", cacheControl);
	for (const [name, value] of outerPolicyHeaders) if (name !== "cache-control" && isCdnResponsePolicyHeader(name) && isNonCacheableCdnResponsePolicy(name, value)) {
		applyCdnResponseHeaders(headers, { cacheControl: NO_STORE_CACHE_CONTROL });
		return;
	}
}
/** Apply adapter-owned build identity to an HTML or RSC page response. */
function applyCdnResponseIdentityHeaders(response, request) {
	const accept = request.headers.get("Accept")?.toLowerCase() ?? "";
	const isPagesDataRequest = /(?:^|\/)_next\/data\/[^/]+\/.+\.json$/.test(new URL(request.url).pathname);
	if (request.headers.get("RSC") !== "1" && !accept.includes("text/html") && !isPagesDataRequest) return response;
	return applyCdnResponseBuildIdentityHeaders(response);
}
/** Apply adapter-owned build identity to an already-classified response. */
function applyCdnResponseBuildIdentityHeaders(response) {
	const map = getCdnCacheAdapter().buildResponseIdentityHeaders?.();
	if (!map || Object.keys(map).length === 0) return response;
	try {
		applyResponseHeaderMap(response.headers, map);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		applyResponseHeaderMap(headers, map);
		return new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
	}
}
function applyResponseHeaderMap(headers, map) {
	for (const [name, value] of Object.entries(map)) if (value === null) headers.delete(name);
	else headers.set(name, value);
}
/**
* Matches Next.js's `getCacheControlHeader` stale window semantics while
* preserving vinext's legacy unbounded SWR header when no expire ceiling is
* available yet.
*
* Next.js source:
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/lib/cache-control.ts
*/
function buildRevalidateCacheControl(revalidateSeconds, expireSeconds) {
	if (revalidateSeconds === false) return STATIC_CACHE_CONTROL;
	if (expireSeconds === void 0) return `s-maxage=${revalidateSeconds}, stale-while-revalidate`;
	if (revalidateSeconds >= expireSeconds) return `s-maxage=${revalidateSeconds}`;
	return `s-maxage=${revalidateSeconds}, stale-while-revalidate=${expireSeconds - revalidateSeconds}`;
}
/**
* Builds Cache-Control for ISR cache reads. HIT responses and STALE responses
* with stored expire metadata use the same route policy because Next.js derives
* this header from cache-control metadata, not from the cache hit/stale state.
* STALE entries without expire metadata keep vinext's legacy `s-maxage=0`
* fallback so older cache entries are not treated as newly fresh downstream.
*/
function buildCachedRevalidateCacheControl(cacheState, revalidateSeconds, expireSeconds) {
	if (revalidateSeconds === false || revalidateSeconds === Infinity) return STATIC_CACHE_CONTROL;
	if (cacheState === "STALE" && expireSeconds === void 0) return STALE_REVALIDATE_CACHE_CONTROL;
	return buildRevalidateCacheControl(revalidateSeconds, expireSeconds);
}
//#endregion
export { BROWSER_REVALIDATE_CACHE_CONTROL, NEVER_CACHE_CONTROL, NO_STORE_CACHE_CONTROL, SERVER_ACTION_CACHE_CONTROL, STATIC_CACHE_CONTROL, applyCdnResponseBuildIdentityHeaders, applyCdnResponseHeaders, applyCdnResponseIdentityHeaders, buildCachedRevalidateCacheControl, buildRevalidateCacheControl, captureCdnResponsePolicyHeaders, captureCdnResponsePolicyOverrides, hasCdnResponsePolicy, hasExplicitNonCacheableResponsePolicy, isCdnResponsePolicyHeader, isNonCacheableCacheControl, isNonCacheableCdnResponsePolicy, readCdnResponseCacheControl, readCdnResponsePolicyHeaderName, reconcileCdnResponseHeadersAfterOuterPolicy, shouldUseNextDeployCacheControl, validateCdnRequest };
