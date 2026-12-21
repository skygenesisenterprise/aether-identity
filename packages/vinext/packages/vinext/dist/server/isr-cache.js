import { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER } from "../utils/protocol-headers.js";
import { normalizePathnameForRouteMatch } from "../routing/utils.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { isInterceptionMatchedUrlPath } from "./normalize-path.js";
import { reportRequestError } from "./instrumentation.js";
import { logRequestError } from "./request-error-log.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
import { normalizeMountedSlotsHeader } from "./app-mounted-slots-header.js";
import { APP_RSC_RENDER_MODE_NAVIGATION, getRscRenderModeCacheVariant } from "./app-rsc-render-mode.js";
import { getRevalidateSecret, isOnDemandRevalidateRequest, isRevalidateSecret } from "./revalidation-request.js";
import { createHash } from "node:crypto";
//#region src/server/isr-cache.ts
/**
* ISR (Incremental Static Regeneration) cache layer.
*
* Wraps the pluggable CacheHandler with stale-while-revalidate semantics:
* - Fresh hit: serve immediately
* - Stale hit: serve immediately + trigger background regeneration
* - Miss: render synchronously, cache, serve
*
* Background regeneration is deduped — only one regeneration per cache key
* runs at a time, preventing thundering herd on popular pages.
*
* This layer works with any CacheHandler backend (memory, Redis, KV, etc.)
* because it only uses the standard get/set interface.
*/
/**
* Get a cache entry with staleness information.
*
* Returns { value, isStale: false } for fresh entries,
* { value, isStale: true } for stale-but-usable entries,
* { value, isStale: true, isExpired: true } for entries that must be retained
* as regeneration input but not served, or null for cache misses.
*/
async function isrGet(key) {
	const result = await getCdnCacheAdapter().get(key);
	if (!result) return null;
	const isExpired = result.cacheState === "expired";
	return {
		value: result,
		isStale: isExpired || result.cacheState === "stale",
		...isExpired ? { isExpired: true } : {}
	};
}
/**
* Assemble cache-control metadata, omitting the dimensions the producing
* render made no claim about. Shared by every ISR writer so `expire`/`stale`
* are never invented from `revalidate`.
*/
function isrCacheControl(revalidateSeconds, claims = {}) {
	return {
		revalidate: revalidateSeconds,
		...claims.expireSeconds === void 0 ? {} : { expire: claims.expireSeconds },
		...claims.staleSeconds === void 0 ? {} : { stale: claims.staleSeconds }
	};
}
/**
* The route-level `expireTime` only bounds a finite revalidate. Like Next.js,
* a `revalidate = false` entry keeps no expire of its own and stays until it
* is invalidated; only a cacheLife expire can bound it.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/index.ts#L3035-L3058
*/
function resolveRouteExpireSeconds(revalidateSeconds, expireSeconds) {
	return revalidateSeconds === false || revalidateSeconds === Infinity ? void 0 : expireSeconds;
}
/**
* Store a value in the ISR cache under the given write policy.
*/
async function isrSet(key, data, policy) {
	await getCdnCacheAdapter().set(key, data, {
		cacheControl: policy.cacheControl,
		revalidate: policy.cacheControl.revalidate,
		tags: policy.tags ?? []
	});
}
async function isrSetPrerenderedAppPage(key, data, metadata) {
	const revalidateSeconds = metadata.revalidateSeconds;
	const tags = metadata.tags;
	if (process.env.NEXT_PRIVATE_DEBUG_CACHE) console.debug("[vinext] ISR: seed", key);
	const ctx = {};
	if (revalidateSeconds !== void 0) {
		ctx.revalidate = revalidateSeconds;
		ctx.cacheControl = isrCacheControl(revalidateSeconds, metadata);
	}
	if (tags && tags.length > 0) ctx.tags = tags;
	await getCdnCacheAdapter().set(key, data, ctx);
}
const _PENDING_REGEN_KEY = Symbol.for("vinext.isrCache.pendingRegenerations");
const _g = globalThis;
const pendingRegenerations = _g[_PENDING_REGEN_KEY] ??= /* @__PURE__ */ new Map();
const _PENDING_ON_DEMAND_REGEN_KEY = Symbol.for("vinext.isrCache.pendingOnDemandRegenerations");
const pendingOnDemandRegenerations = _g[_PENDING_ON_DEMAND_REGEN_KEY] ??= /* @__PURE__ */ new Map();
/** Coalesce same-key synchronous on-demand revalidations. */
function coalesceOnDemandRevalidation(key, renderFn) {
	const pending = pendingOnDemandRegenerations.get(key);
	if (pending) return pending;
	const promise = shareIsolatePromise(Promise.resolve().then(renderFn).finally(() => {
		if (pendingOnDemandRegenerations.get(key) === promise) pendingOnDemandRegenerations.delete(key);
	}));
	pendingOnDemandRegenerations.set(key, promise);
	return promise;
}
/**
* Coalesce same-key on-demand revalidations whose render answers with a
* Response, or null for no match. Every caller gets its own copy of the one
* render's response. `method` is the request method the response answers.
*/
async function coalesceOnDemandResponse(key, method, renderFn) {
	const snapshot = await coalesceOnDemandRevalidation(key, async () => {
		const response = await renderFn();
		if (!response) return null;
		const hasBody = method !== "HEAD" && response.status !== 204 && response.status !== 205 && response.status !== 304;
		if (!hasBody) await response.body?.cancel();
		return {
			body: hasBody ? new Uint8Array(await response.arrayBuffer()) : null,
			headers: [...response.headers.entries()],
			status: response.status,
			statusText: response.statusText
		};
	});
	if (!snapshot) return null;
	return new Response(snapshot.body?.slice() ?? null, {
		headers: snapshot.headers,
		status: snapshot.status,
		statusText: snapshot.statusText
	});
}
/**
* Trigger a background regeneration for a cache key.
*
* If a regeneration for this key is already in progress, this is a no-op.
* The renderFn should produce the new cache value and call isrSet internally.
*
* On Cloudflare Workers the regeneration promise is registered with
* `ctx.waitUntil()` via the ALS-backed ExecutionContext, keeping the isolate
* alive until the regeneration completes even after the Response is returned.
*
* When `errorContext` is provided and the render function fails, the error
* is reported via `reportRequestError` (instrumentation hook) with
* `revalidateReason: "stale"`, unless `shouldReport` suppresses an error that
* an inner render boundary already reported.
*/
function triggerBackgroundRegeneration(key, renderFn, errorContext) {
	if (!getCdnCacheAdapter().ownsBackgroundRevalidation) return;
	if (pendingRegenerations.has(key)) return;
	const promise = renderFn().catch(async (err) => {
		const message = `[vinext] ISR background regeneration failed for ${key}:`;
		if (errorContext) logRequestError(message, err);
		else console.error(message, err);
		if (errorContext && (errorContext.shouldReport?.(err) ?? true)) await reportRequestError(err, {
			path: key,
			method: "GET",
			headers: {}
		}, {
			routerKind: errorContext.routerKind,
			routePath: errorContext.routePath,
			routeType: errorContext.routeType,
			revalidateReason: "stale"
		});
	}).finally(() => {
		pendingRegenerations.delete(key);
	});
	pendingRegenerations.set(key, promise);
	getRequestExecutionContext()?.waitUntil(promise);
}
/**
* Build a CachedPagesValue for the Pages Router ISR cache.
*/
function buildPagesCacheValue(html, pageData, status) {
	return {
		kind: "PAGES",
		html,
		pageData,
		headers: void 0,
		status
	};
}
/**
* Build a CachedAppPageValue for the App Router ISR cache.
*/
function buildAppPageCacheValue(html, rscData, status, renderObservation, headers) {
	const value = {
		kind: "APP_PAGE",
		html,
		rscData,
		headers,
		postponed: void 0,
		status
	};
	if (renderObservation) value.renderObservation = renderObservation;
	return value;
}
function normalizeCachePathname(pathname) {
	return pathname === "/" ? "/" : pathname.replace(/\/$/, "");
}
/**
* Digest a request-controlled key part. It must be collision resistant: a
* crafted value that shared a weaker hash with another would share its entry.
*/
function digestKeyPart(value) {
	return createHash("sha256").update(value).digest("hex");
}
function buildCacheKey(prefix, pathname, suffix) {
	const normalized = normalizeCachePathname(pathname);
	const suffixPart = suffix ? `:${suffix}` : "";
	const key = `${prefix}:${normalized}${suffixPart}`;
	if (key.length <= 200) return key;
	return `${prefix}:__hash:${digestKeyPart(normalized)}${suffixPart}`;
}
/**
* Compute an ISR cache key for a given router type and pathname.
* Long pathnames are hashed to stay within KV key-length limits (512 bytes).
*/
function isrCacheKey(router, pathname, buildId) {
	return buildCacheKey(buildId ? `${router}:${buildId}` : router, pathname);
}
/** Build and request time share the same locale-stripped Pages pathname identity. */
function pagesIsrCacheKey(pathname, buildId, i18nCacheVariant) {
	return isrCacheKey("pages:v2", normalizeCachePathname(normalizePathnameForRouteMatch(pathname)) + (i18nCacheVariant ? `::i18n=${encodeURIComponent(i18nCacheVariant)}` : ""), buildId);
}
/**
* Compute an App Router ISR key for one cache artifact.
*
* App pages store HTML, RSC payloads, and route-handler responses separately.
* The suffix mirrors Next.js's separate on-disk app artifacts while keeping the
* Cloudflare KV key under its 512-byte limit for long pathnames.
*/
function appIsrCacheKey(pathname, suffix, buildId = process.env.__VINEXT_BUILD_ID) {
	return buildCacheKey(buildId ? `app:v2:${buildId}` : "app:v2", pathname, suffix);
}
/**
* Compute the ISR key for a PPR fallback shell artifact, such as the HTML for
* `/en/[slug]`. Shells get their own namespace: a request for the literal path
* `/en/%5Bslug%5D` decodes to the same pathname, and its render must not be
* stored where every unknown `[slug]` reads its shell. The namespace is a
* prefix of its own rather than a part after the build ID, which can contain
* `:` and so could spell it.
*/
function appIsrFallbackShellKey(pathname, suffix, buildId = process.env.__VINEXT_BUILD_ID) {
	return buildCacheKey(buildId ? `app-fallback-shell:v1:${buildId}` : "app-fallback-shell:v1", pathname, suffix);
}
function appIsrHtmlKey(pathname) {
	return appIsrCacheKey(pathname, "html");
}
function appIsrFallbackShellHtmlKey(pathname) {
	return appIsrFallbackShellKey(pathname, "html");
}
function normalizeInterceptionContextForCacheKey(interceptionContext) {
	return isInterceptionMatchedUrlPath(interceptionContext) ? interceptionContext : null;
}
/**
* Build the ISR cache key for an RSC payload.
*
* Variants are sequenced in order: `source:<hash>` (intercepted source context,
* only when an interception context is present), `selector:<hash>` (a verified
* supplemental interception edge), `slots:<hash>` (mounted parallel route slots),
* and optionally `<render-mode-variant>` (for example,
* `prefetch-loading-shell`). Existing cached entries under the old format will
* become unreachable after deployment. This is acceptable because ISR entries
* have TTLs and will be regenerated on the next request.
*/
function appIsrRscKey(pathname, mountedSlotsHeader, renderMode = APP_RSC_RENDER_MODE_NAVIGATION, interceptionContext, interceptionId) {
	const normalizedMountedSlotsHeader = normalizeMountedSlotsHeader(mountedSlotsHeader);
	const sourceVariant = interceptionContext === void 0 || interceptionContext === null ? null : normalizeInterceptionContextForCacheKey(interceptionContext);
	const variant = [
		sourceVariant ? `source:${digestKeyPart(sourceVariant)}` : null,
		interceptionId ? `selector:${digestKeyPart(interceptionId)}` : null,
		normalizedMountedSlotsHeader ? `slots:${digestKeyPart(normalizedMountedSlotsHeader)}` : null,
		getRscRenderModeCacheVariant(renderMode)
	].filter((part) => part !== null).join(":");
	return appIsrCacheKey(pathname, variant ? `rsc:${variant}` : "rsc");
}
function appIsrRouteKey(pathname) {
	return appIsrCacheKey(pathname, pathname !== "/" && pathname.endsWith("/") ? "route:trailing-slash" : "route");
}
//#endregion
export { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER, appIsrCacheKey, appIsrFallbackShellHtmlKey, appIsrFallbackShellKey, appIsrHtmlKey, appIsrRouteKey, appIsrRscKey, buildAppPageCacheValue, buildPagesCacheValue, coalesceOnDemandResponse, coalesceOnDemandRevalidation, getRevalidateSecret, isOnDemandRevalidateRequest, isRevalidateSecret, isrCacheControl, isrCacheKey, isrGet, isrSet, isrSetPrerenderedAppPage, normalizeMountedSlotsHeader, pagesIsrCacheKey, resolveRouteExpireSeconds, triggerBackgroundRegeneration };
