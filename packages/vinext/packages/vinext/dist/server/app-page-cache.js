import { VINEXT_MOUNTED_SLOTS_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { VINEXT_PARAMS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, VINEXT_SPECIAL_ERROR_STATUS_HEADER } from "./headers.js";
import { applyCdnResponseHeaders } from "./cache-control.js";
import { decideIsr } from "./isr-decision.js";
import { buildAppPageCacheValue, isrCacheControl, resolveRouteExpireSeconds } from "./isr-cache.js";
import { resolveClientStaleTimeSeconds } from "../utils/cache-control-metadata.js";
import { encodeCacheTag } from "../utils/encode-cache-tag.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { markFrameworkLinkHeaders } from "./app-response-header-provenance.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CONTENT_TYPE, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader } from "./app-rsc-cache-busting.js";
import { isAppPprDynamicFallbackShellHtml } from "./app-ppr-fallback-shell.js";
import { hasQueryInvariantRenderProof } from "./cache-proof.js";
import { applyClientStaleTimeHeader, applyEdgeRuntimeHeader } from "./app-page-response.js";
import { finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse, scheduleAppPageRscCacheWrite } from "./app-page-cache-finalizer.js";
import { buildPageCacheTags } from "./implicit-tags.js";
//#region src/server/app-page-cache.ts
function recordAppPageCacheOutcome(recordCacheOutcome, input) {
	try {
		recordCacheOutcome?.(input);
	} catch {}
}
function buildAppPageCacheTags(pathname, extraTags) {
	const tags = [
		pathname,
		`_N_T_${pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname}`,
		"_N_T_/layout"
	];
	const segments = pathname.split("/");
	let built = "";
	for (let index = 1; index < segments.length; index++) {
		const segment = segments[index];
		if (segment) {
			built += `/${segment}`;
			tags.push(`_N_T_${built}/layout`);
		}
	}
	tags.push(`_N_T_${built}/page`);
	for (const tag of extraTags) if (!tags.includes(tag)) tags.push(tag);
	return tags.map(encodeCacheTag);
}
function buildAppRouteCacheTags(pathname, extraTags, routeSegments) {
	return buildPageCacheTags(pathname, [...extraTags], [...routeSegments], "route");
}
function buildAppPageCachedHeaders(options) {
	const headers = new Headers({
		"Content-Type": options.contentType,
		Vary: VINEXT_RSC_VARY_HEADER
	});
	applyCdnResponseHeaders(headers, { cacheControl: options.cacheControl });
	setCacheStateHeaders(headers, options.cacheState);
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	if (options.params && Object.keys(options.params).length > 0) headers.set(VINEXT_PARAMS_HEADER, encodeURIComponent(JSON.stringify(options.params)));
	if (options.mountedSlotsHeader) headers.set(VINEXT_MOUNTED_SLOTS_HEADER, options.mountedSlotsHeader);
	applyClientStaleTimeHeader(headers, options.staleTimeSeconds);
	for (const [name, value] of Object.entries(options.storedHeaders ?? {})) {
		if (name.toLowerCase() === "link") continue;
		for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
	}
	mergeMiddlewareResponseHeaders(headers, options.middlewareHeaders ?? null);
	if (options.linkHeader) {
		if (Array.isArray(options.linkHeader)) for (const value of options.linkHeader) headers.append("Link", value);
		else headers.append("Link", options.linkHeader);
	}
	return headers;
}
function getCachedAppPageValue(entry) {
	return entry?.value.value && entry.value.value.kind === "APP_PAGE" ? entry.value.value : null;
}
function resolveRegeneratedAppPageCacheControl(options) {
	const renderRevalidateSeconds = options.renderCacheControl?.revalidate;
	let revalidateSeconds;
	if (typeof renderRevalidateSeconds === "number") revalidateSeconds = options.routeRevalidateSeconds === null ? renderRevalidateSeconds : Math.min(options.routeRevalidateSeconds, renderRevalidateSeconds);
	else revalidateSeconds = options.routeRevalidateSeconds ?? 0;
	return isrCacheControl(revalidateSeconds, {
		expireSeconds: options.renderCacheControl?.expire ?? resolveRouteExpireSeconds(revalidateSeconds, options.expireSeconds),
		staleSeconds: resolveClientStaleTimeSeconds(options.renderCacheControl)
	});
}
/**
* When a regeneration fails, Next.js re-stores the previous entry with a short
* revalidate so it isn't retried on every request
* (`server/response-cache/index.ts`). `revalidate = false`, which vinext holds
* as Infinity, retries after 3 s like Next.js's `revalidate || 3`.
*/
function resolveRegenerationFailureCacheControl(previous) {
	const previousRevalidate = typeof previous.revalidate === "number" && Number.isFinite(previous.revalidate) ? previous.revalidate : 0;
	const revalidate = Math.min(Math.max(previousRevalidate || 3, 3), 30);
	return {
		revalidate,
		...previous.expire === void 0 ? {} : { expire: Math.max(revalidate + 3, previous.expire) },
		...previous.stale === void 0 ? {} : { stale: previous.stale }
	};
}
/**
* Next.js stamps every prerender with the stale time it collected. A render
* that made no `cacheLife` claim keeps the `INFINITE_CACHE` sentinel, which
* resolves to `experimental.staleTimes.static` (`createSelectStaleTime` in
* `server/app-render/stale-time.ts`, applied by
* `applyMetadataFromPrerenderResult` in `app-render.tsx`). Its client only
* caches a navigation response for that long under
* `experimental.cachedNavigations` (`fetch-server-response.ts`); otherwise the
* value only dates prefetches. vinext's client reuses navigation responses for
* any advertised stale time, so the unclaimed value is only advertised when
* cached navigations are on.
*/
function resolveUnclaimedPrerenderStaleTimeSeconds(isRoutePPREnabled) {
	if (isRoutePPREnabled !== true) return void 0;
	if (String(process.env.__NEXT_EXPERIMENTAL_CACHED_NAVIGATIONS) !== "true") return void 0;
	const raw = process.env.__NEXT_CLIENT_ROUTER_STATIC_STALETIME;
	const seconds = raw === void 0 || raw === "" ? 300 : Number(raw);
	return Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : void 0;
}
function isRedirectStatus(status) {
	return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}
function buildAppPageCachedResponse(cachedValue, options) {
	const storedStatus = cachedValue.status || 200;
	const isRedirect = isRedirectStatus(storedStatus);
	const isHttpErrorFallbackStatus = storedStatus === 401 || storedStatus === 403 || storedStatus === 404;
	const replayStatus = options.isRscRequest && (isRedirect || options.isRoutePPREnabled === true) ? 200 : storedStatus;
	const status = isRedirect || isHttpErrorFallbackStatus ? replayStatus : options.middlewareStatus ?? replayStatus;
	const { cacheControl } = decideIsr({
		cacheState: options.cacheState,
		kind: "app-page",
		revalidateSeconds: options.revalidateSeconds,
		expireSeconds: options.expireSeconds,
		cacheControlMeta: options.cacheControl
	});
	const staleTimeSeconds = resolveClientStaleTimeSeconds(options.cacheControl) ?? resolveUnclaimedPrerenderStaleTimeSeconds(options.isRoutePPREnabled);
	if (options.isRscRequest) {
		if (!cachedValue.rscData) return null;
		const rscHeaders = buildAppPageCachedHeaders({
			cacheControl,
			cacheState: options.cacheState,
			contentType: VINEXT_RSC_CONTENT_TYPE,
			isEdgeRuntime: options.isEdgeRuntime,
			middlewareHeaders: options.middlewareHeaders,
			mountedSlotsHeader: options.mountedSlotsHeader,
			params: options.params,
			staleTimeSeconds,
			storedHeaders: cachedValue.headers
		});
		if (options.renderedPathAndSearch) rscHeaders.set(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, encodeURIComponent(options.renderedPathAndSearch));
		applyRscCompatibilityIdHeader(rscHeaders);
		applyRscDeploymentIdHeader(rscHeaders);
		if (isHttpErrorFallbackStatus && status === storedStatus) rscHeaders.set(VINEXT_SPECIAL_ERROR_STATUS_HEADER, String(storedStatus));
		return new Response(cachedValue.rscData, {
			status,
			headers: rscHeaders
		});
	}
	if (typeof cachedValue.html !== "string" || cachedValue.html.length === 0 && !isRedirect) return null;
	const htmlHeaders = buildAppPageCachedHeaders({
		cacheControl,
		cacheState: options.cacheState,
		contentType: "text/html; charset=utf-8",
		isEdgeRuntime: options.isEdgeRuntime,
		linkHeader: cachedValue.headers?.link,
		middlewareHeaders: options.middlewareHeaders,
		staleTimeSeconds,
		storedHeaders: cachedValue.headers
	});
	const response = new Response(cachedValue.html, {
		status,
		headers: htmlHeaders
	});
	markFrameworkLinkHeaders(response.headers, cachedValue.headers?.link);
	return response;
}
async function serveAppPageCachedHtml(options, transformValue) {
	if (options.cached?.isExpired) {
		options.isrDebug?.("MISS (expired)", options.pathname);
		return null;
	}
	if (typeof options.cachedValue.html !== "string" || options.cachedValue.html.length === 0) {
		if (options.cached?.isStale) options.scheduleRegeneration();
		options.isrDebug?.(options.emptyDebugMessage, options.pathname);
		return null;
	}
	const cacheState = options.cached?.isStale ? "STALE" : "HIT";
	if (options.cached?.isStale) options.scheduleRegeneration();
	const response = buildAppPageCachedResponse(transformValue ? transformValue(options.cachedValue) : options.cachedValue, {
		cacheState,
		cacheControl: options.cached?.value.cacheControl,
		expireSeconds: options.expireSeconds,
		isEdgeRuntime: options.isEdgeRuntime,
		isRscRequest: false,
		middlewareHeaders: options.middlewareHeaders,
		middlewareStatus: options.middlewareStatus,
		revalidateSeconds: options.revalidateSeconds
	});
	if (!response) return null;
	options.isrDebug?.(`${cacheState} (${options.stateDebugLabel})`, options.pathname);
	options.clearRequestContext();
	return response;
}
async function readAppPageCacheResponse(options) {
	if (options.isRscRequest && options.mountedSlotsHeader) {
		options.isrDebug?.("MISS (mounted slots RSC variant)", options.cleanPathname);
		return null;
	}
	const isrKey = options.isRscRequest ? options.isrRscKey(options.cleanPathname, null, options.renderMode, options.interceptionContext, options.interceptionId) : options.isrHtmlKey(options.cleanPathname);
	const artifact = options.isRscRequest ? "rsc" : "html";
	let paramsFailure;
	const resolveCachedResponseParams = async (cachedValue) => {
		if (!options.isRscRequest || !cachedValue.rscData) return void 0;
		try {
			return await options.resolveParams?.();
		} catch (error) {
			paramsFailure = { error };
			throw error;
		}
	};
	try {
		const cached = await options.isrGet(isrKey);
		const cachedValue = getCachedAppPageValue(cached);
		if (cached?.isExpired) {
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "expired"
			});
			options.isrDebug?.("MISS (expired)", options.cleanPathname);
			return null;
		}
		if (cached && !cachedValue) {
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "non-app-page-entry"
			});
			options.isrDebug?.("MISS (non app-page cache entry)", options.cleanPathname);
			return null;
		}
		if (cachedValue && options.hasRequestSearchParams === true && cachedValue.prerendered !== true && !hasQueryInvariantRenderProof(cachedValue.renderObservation)) {
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "query-variant-unproven"
			});
			options.isrDebug?.("MISS (query-bearing request lacks cache proof)", options.cleanPathname);
			return null;
		}
		if (cachedValue && !cached?.isStale) {
			const hitResponse = buildAppPageCachedResponse(cachedValue, {
				cacheState: "HIT",
				cacheControl: cached?.value.cacheControl,
				expireSeconds: options.expireSeconds,
				isEdgeRuntime: options.isEdgeRuntime,
				isRoutePPREnabled: options.isRoutePPREnabled,
				isRscRequest: options.isRscRequest,
				middlewareHeaders: options.middlewareHeaders,
				middlewareStatus: options.middlewareStatus,
				mountedSlotsHeader: options.mountedSlotsHeader,
				params: await resolveCachedResponseParams(cachedValue),
				renderedPathAndSearch: options.renderedPathAndSearch,
				revalidateSeconds: options.revalidateSeconds
			});
			if (hitResponse) {
				recordAppPageCacheOutcome(options.recordCacheOutcome, {
					artifact,
					cacheKey: isrKey,
					outcome: "hit",
					reason: "served"
				});
				options.isrDebug?.(options.isRscRequest ? "HIT (RSC)" : "HIT (HTML)", options.cleanPathname);
				options.clearRequestContext();
				return hitResponse;
			}
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "empty-entry"
			});
			options.isrDebug?.("MISS (empty cached entry)", options.cleanPathname);
		}
		if (cached?.isStale && cachedValue) {
			const keepPreviousEntry = async (key, previous) => {
				const previousValue = getCachedAppPageValue(previous);
				const previousCacheControl = previous.value.cacheControl;
				const previousTags = previousValue?.renderObservation?.cacheTags;
				if (!previousValue || !previousCacheControl || !previousTags || previous.isExpired) return;
				try {
					const current = await options.isrGet(key);
					if (!current || current.value.lastModified === previous.value.lastModified) await options.isrSet(key, previousValue, {
						cacheControl: resolveRegenerationFailureCacheControl(previousCacheControl),
						tags: [...previousTags]
					});
				} catch (storeError) {
					console.error(`[vinext] Failed to keep the previous entry for ${key}:`, storeError);
				}
			};
			const regeneratesDocument = !options.isRscRequest || options.isDynamicRscRequest !== true && isrKey === options.isrRscKey(options.cleanPathname, null);
			const htmlKey = options.isRscRequest ? regeneratesDocument ? options.isrHtmlKey(options.cleanPathname) : null : isrKey;
			const regenerate = async () => {
				const revalidatedPage = await options.renderFreshPageForCache({ renderDocument: regeneratesDocument });
				const cacheControl = resolveRegeneratedAppPageCacheControl({
					expireSeconds: options.expireSeconds,
					renderCacheControl: revalidatedPage.cacheControl,
					routeRevalidateSeconds: revalidatedPage.revalidateSeconds === void 0 ? options.revalidateSeconds || null : revalidatedPage.revalidateSeconds
				});
				if (options.isRoutePPREnabled !== true && (revalidatedPage.usedDynamicApi || cacheControl.revalidate === 0)) throw new Error(`Page changed from static to dynamic at runtime ${options.cleanPathname}
see more here https://nextjs.org/docs/messages/app-static-to-dynamic-error`);
				const documentKey = options.isRscRequest && revalidatedPage.html === "" ? null : htmlKey;
				if (!hasQueryInvariantRenderProof(revalidatedPage.rscRenderObservation) || documentKey !== null && !hasQueryInvariantRenderProof(revalidatedPage.htmlRenderObservation)) {
					options.isrDebug?.("regen write skipped (searchParams not proven unread)", isrKey);
					return;
				}
				const rscKey = options.isRscRequest ? isrKey : options.isrRscKey(options.cleanPathname, null, options.renderMode, options.interceptionContext, options.interceptionId);
				const store = async (key, value) => {
					try {
						await options.isrSet(key, value, {
							cacheControl,
							tags: revalidatedPage.tags
						});
						return true;
					} catch (storeError) {
						console.warn(`[vinext] Failed to update prerender cache for ${key}:`, storeError);
						return false;
					}
				};
				const status = revalidatedPage.status ?? 200;
				if (!await store(rscKey, buildAppPageCacheValue("", revalidatedPage.rscData, status, revalidatedPage.rscRenderObservation, revalidatedPage.headers))) return;
				if (documentKey !== null) {
					if (!await store(documentKey, buildAppPageCacheValue(revalidatedPage.html, void 0, status, revalidatedPage.htmlRenderObservation, revalidatedPage.linkHeader ? {
						...revalidatedPage.headers,
						link: revalidatedPage.linkHeader
					} : revalidatedPage.headers))) return;
				}
				options.isrDebug?.("regen complete", options.cleanPathname);
			};
			options.scheduleBackgroundRegeneration(htmlKey ?? isrKey, async () => {
				try {
					await regenerate();
				} catch (error) {
					await keepPreviousEntry(isrKey, cached);
					throw error;
				}
			});
			const staleResponse = buildAppPageCachedResponse(cachedValue, {
				cacheState: "STALE",
				cacheControl: cached.value.cacheControl,
				expireSeconds: options.expireSeconds,
				isEdgeRuntime: options.isEdgeRuntime,
				isRoutePPREnabled: options.isRoutePPREnabled,
				isRscRequest: options.isRscRequest,
				middlewareHeaders: options.middlewareHeaders,
				middlewareStatus: options.middlewareStatus,
				mountedSlotsHeader: options.mountedSlotsHeader,
				params: await resolveCachedResponseParams(cachedValue),
				renderedPathAndSearch: options.renderedPathAndSearch,
				revalidateSeconds: options.revalidateSeconds
			});
			if (staleResponse) {
				recordAppPageCacheOutcome(options.recordCacheOutcome, {
					artifact,
					cacheKey: isrKey,
					outcome: "stale",
					reason: "served"
				});
				options.isrDebug?.(options.isRscRequest ? "STALE (RSC)" : "STALE (HTML)", options.cleanPathname);
				options.clearRequestContext();
				return staleResponse;
			}
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "stale-empty-entry"
			});
			options.isrDebug?.("STALE MISS (empty stale entry)", options.cleanPathname);
		}
		if (!cached) {
			recordAppPageCacheOutcome(options.recordCacheOutcome, {
				artifact,
				cacheKey: isrKey,
				outcome: "miss",
				reason: "no-entry"
			});
			options.isrDebug?.("MISS (no cache entry)", options.cleanPathname);
		}
	} catch (isrReadError) {
		if (paramsFailure) throw paramsFailure.error;
		recordAppPageCacheOutcome(options.recordCacheOutcome, {
			artifact,
			cacheKey: isrKey,
			outcome: "miss",
			reason: "read-error"
		});
		console.error("[vinext] ISR cache read error:", isrReadError);
	}
	return null;
}
async function readAppPageFallbackShellCacheResponse(options) {
	const isrKey = options.isrFallbackShellHtmlKey(options.fallbackPathname);
	try {
		const cached = await options.isrGet(isrKey);
		const cachedValue = getCachedAppPageValue(cached);
		if (!cachedValue) {
			options.isrDebug?.("MISS (fallback shell)", options.fallbackPathname);
			return null;
		}
		if (isAppPprDynamicFallbackShellHtml(cachedValue.html)) {
			options.isrDebug?.("MISS (dynamic fallback shell requires resume)", options.fallbackPathname);
			return null;
		}
		return await serveAppPageCachedHtml({
			cached,
			cachedValue,
			clearRequestContext: options.clearRequestContext,
			emptyDebugMessage: "MISS (empty fallback shell)",
			expireSeconds: options.expireSeconds,
			isEdgeRuntime: options.isEdgeRuntime,
			isrDebug: options.isrDebug,
			middlewareHeaders: options.middlewareHeaders,
			middlewareStatus: options.middlewareStatus,
			pathname: options.fallbackPathname,
			revalidateSeconds: options.revalidateSeconds,
			scheduleRegeneration() {},
			stateDebugLabel: "fallback shell"
		}, (value) => ({
			...value,
			html: options.rewriteHtml(value.html)
		}));
	} catch (isrReadError) {
		options.isrDebug?.("MISS (fallback shell read error)", options.fallbackPathname);
		console.error("[vinext] ISR fallback shell cache read error:", isrReadError);
		return null;
	}
}
//#endregion
export { buildAppPageCacheTags, buildAppPageCachedResponse, buildAppRouteCacheTags, finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse, readAppPageCacheResponse, readAppPageFallbackShellCacheResponse, scheduleAppPageRscCacheWrite };
