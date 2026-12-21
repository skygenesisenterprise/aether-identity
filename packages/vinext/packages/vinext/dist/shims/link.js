"use client";
import { isBotUserAgent } from "../utils/html-limited-bots.js";
import { isDangerousScheme, reportBlockedDangerousNavigation } from "./url-safety.js";
import { addLocalePrefix, getDomainLocaleUrl } from "../utils/domain-locale.js";
import { RouterContext } from "./internal/router-context.js";
import { getPagesMiddlewareDataHref, prefetchPagesData, resolvePagesDataNavigationTarget } from "./internal/pages-data-target.js";
import { markAppRouteDetectedOnPrefetch } from "./internal/app-route-detection.js";
import { isAbsoluteOrProtocolRelativeUrl, normalizePathTrailingSlash, toCanonicalBrowserNavigationHref, toSameOriginAppPath, withBasePath } from "./url-utils.js";
import { interpolateDynamicRouteHref, resolveDynamicRouteHref } from "./internal/interpolate-as.js";
import { formatUrlObject, formatUrlObjectWithValidation } from "./internal/format-url-object.js";
import { normalizeRouterHref, resolvePagesRouterHref } from "./internal/normalize-router-href.js";
import { getCurrentRoutePathnameForWarning } from "./internal/route-pattern-for-warning.js";
import { getCurrentBrowserLocale } from "./client-locale.js";
import { NAVIGATION_RUNTIME_KEY, getNavigationRuntime, isNavigationRuntimeFunctions, loadNavigationRuntimeRouteManifest, registerNavigationRuntimeFunctions } from "../client/navigation-runtime.js";
import { navigatePagesRouterLinkWithFallback, resolvePagesRouterQueryOnlyHref } from "../client/pages-router-link-navigation.js";
import { cancelQueuedAppPrefetchFetch, getAppPrefetchFetchClaimSequence, isAppPrefetchFetchClaimed, scheduleAppPrefetchFetch } from "./internal/app-prefetch-fetch-queue.js";
import { getI18nContext } from "./i18n-context.js";
import { canLinkIntentPrefetch, canLinkPrefetch, getLinkPrefetchHref } from "./link-prefetch.js";
import { canAutoPrefetchFullAppRoute, resolveAutoAppRoutePrefetch, resolveFullAppRoutePrefetch } from "./internal/app-route-prefetch-policy.js";
import { clearLinkForCurrentNavigation, notifyLinkNavigationStart, setLinkForCurrentNavigation } from "./internal/link-status-registry.js";
import React, { createContext, forwardRef, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { jsx } from "react/jsx-runtime";
//#region src/shims/link.tsx
/**
* next/link shim
*
* Renders an <a> tag with client-side navigation support.
* On click, prevents full page reload and triggers client-side
* page swap via the router's navigation system.
*/
const HAS_PAGES_ROUTER = process.env.__VINEXT_HAS_PAGES_ROUTER !== "false";
const isServer = typeof window === "undefined";
const HAS_CLIENT_REWRITES = process.env.__VINEXT_HAS_CLIENT_REWRITES !== "false";
let loadedNavigationModule = null;
let navigationModulePromise = null;
let loadedHybridClientRouteOwnerModule = null;
let hybridClientRouteOwnerModulePromise = null;
function loadNavigationModule() {
	return navigationModulePromise ??= import("./app-router-navigation.js").then((module) => {
		loadedNavigationModule = module;
		return module;
	});
}
function loadHybridClientRouteOwnerModule() {
	return hybridClientRouteOwnerModulePromise ??= import("./internal/hybrid-client-route-owner.js").then((module) => {
		loadedHybridClientRouteOwnerModule = module;
		return module;
	});
}
let appElementsModulePromise = null;
let appRscCacheBustingModulePromise = null;
let appPrefetchModulesPromise = null;
function loadAppElementsModule() {
	return appElementsModulePromise ??= import("../server/app-elements.js");
}
function loadAppRscCacheBustingModule() {
	return appRscCacheBustingModulePromise ??= import("../server/app-rsc-cache-busting.js");
}
function loadAppPrefetchModules() {
	return appPrefetchModulesPromise ??= Promise.all([
		loadAppElementsModule(),
		loadAppRscCacheBustingModule(),
		import("./internal/app-prefetch-rsc-request.js"),
		import("../server/app-rsc-render-mode.js"),
		import("../server/headers.js")
	]);
}
const LinkStatusContext = createContext({ pending: false });
/**
* useLinkStatus returns the pending state of the enclosing <Link>.
* In Next.js, this is used to show loading indicators while a
* prefetch-triggered navigation is in progress.
*/
function useLinkStatus() {
	return useContext(LinkStatusContext);
}
let linkPrefetchNavigationEpoch = 0;
function notifyLinkNavigationStartAndCancelPrefetchSetup() {
	linkPrefetchNavigationEpoch += 1;
	notifyLinkNavigationStart();
}
if (typeof window !== "undefined") registerNavigationRuntimeFunctions({ notifyLinkNavigationStart: notifyLinkNavigationStartAndCancelPrefetchSetup });
/** basePath from next.config.js, injected by the plugin at build time */
const __basePath = process.env.__NEXT_ROUTER_BASEPATH ?? "";
/** trailingSlash from next.config.js, injected by the plugin at build time */
const __trailingSlash = process.env.__VINEXT_TRAILING_SLASH === "true";
const __prefetchInlining = process.env.__VINEXT_PREFETCH_INLINING === "true";
function resolveHref(href, validate = false) {
	if (typeof href === "string") return href;
	return validate ? formatUrlObjectWithValidation(href) : formatUrlObject(href);
}
function resolvePagesLinkValue(value, pagesRouter) {
	const formatted = resolveHref(value, pagesRouter !== null);
	if (pagesRouter === null) return formatted;
	if (typeof pagesRouter.pathname === "string" && typeof pagesRouter.asPath === "string" && !formatted.startsWith("?") && !formatted.startsWith("#")) return resolvePagesRouterHref(formatted, pagesRouter, __basePath);
	return normalizeRouterHref(formatted, getCurrentRoutePathnameForWarning());
}
function resolvePagesQueryOnlyHref(href) {
	if (!HAS_PAGES_ROUTER) return href;
	if (!href.startsWith("?") && !href.startsWith("#") || typeof window === "undefined") return href;
	const pagesRouter = window.next?.appDir === true ? void 0 : window.next?.router;
	const visibleHref = pagesRouter && "reload" in pagesRouter && "asPath" in pagesRouter && typeof pagesRouter.asPath === "string" ? pagesRouter.asPath : void 0;
	return resolvePagesRouterQueryOnlyHref(href, {
		asPath: visibleHref,
		basePath: __basePath,
		fallbackHref: window.location.href,
		locales: window.__VINEXT_LOCALES__
	});
}
function resolvePagesLinkNavigationHref(href, locale) {
	return normalizePathTrailingSlash(applyLocaleToHref(resolvePagesQueryOnlyHref(href), locale), __trailingSlash);
}
function applyPagesNavigationFallback(href, replace) {
	if (replace) window.history.replaceState({}, "", href);
	else window.history.pushState({}, "", href);
	window.dispatchEvent(new PopStateEvent("popstate"));
}
function resolveLinkPrefetchMode(prefetchProp, isDangerous) {
	if (isDangerous || prefetchProp === false) return "disabled";
	if (prefetchProp === true) return "full";
	return "auto";
}
let validatedNavigationRuntime = null;
let validatedNavigationRuntimeBootstrap = null;
let validatedNavigationRuntimeFunctions = null;
/**
* `hasAppNavigationRuntime()` for Link, which asks on every render and every
* prefetch. Full validation walks the whole navigation runtime, including every
* inline RSC chunk still held by the bootstrap, so skip it while window still
* holds the runtime that last passed it with the same bootstrap and function
* table objects. Registering either replaces that object, and a replaced
* runtime, bootstrap or table falls through to full validation. A table edited
* in place keeps its identity, so the function table is still checked on every
* call (it is cheap); chunks streamed into the held bootstrap are not
* revalidated.
*/
function hasLinkAppNavigationRuntime() {
	if (typeof window === "undefined") return false;
	const runtime = validatedNavigationRuntime;
	if (runtime !== null && Reflect.get(window, NAVIGATION_RUNTIME_KEY) === runtime && runtime.bootstrap === validatedNavigationRuntimeBootstrap && runtime.functions === validatedNavigationRuntimeFunctions) {
		const functions = runtime.functions;
		return isNavigationRuntimeFunctions(functions) && typeof functions.navigate === "function";
	}
	const validated = getNavigationRuntime();
	validatedNavigationRuntime = validated;
	validatedNavigationRuntimeBootstrap = validated?.bootstrap ?? null;
	validatedNavigationRuntimeFunctions = validated?.functions ?? null;
	return typeof validated?.functions.navigate === "function";
}
function getLinkPrefetchRouterMode() {
	return hasLinkAppNavigationRuntime() ? "app" : "pages";
}
/**
* Prefetch a URL for faster navigation.
*
* For App Router (RSC): fetches the RSC payload in the background and
* stores it in an in-memory cache for instant use during navigation.
* For Pages Router: warms the page chunk, prefetches data only for SSG pages,
* and falls back to a document prefetch hint when no page loader matches.
*
* App Router and high-priority prefetches start immediately. Low-priority
* Pages Router fallback prefetches use `requestIdleCallback` (or `setTimeout`
* fallback) to avoid blocking the main thread during initial page load.
*
* `owner` is the visible Link behind a viewport prefetch; see
* `OwnedLinkPrefetch`.
*/
function prefetchUrl(href, mode, priority = "low", pagesRouteHref, locale, owner) {
	if (typeof window === "undefined") return;
	const navigationEpoch = linkPrefetchNavigationEpoch;
	const prefetchHref = getLinkPrefetchHref({
		href,
		basePath: __basePath,
		currentOrigin: window.location.origin
	});
	if (prefetchHref == null) return;
	const fullHref = toCanonicalBrowserNavigationHref(prefetchHref, window.location.href, __basePath, __trailingSlash);
	const routePrefetchHref = pagesRouteHref === void 0 ? prefetchHref : getLinkPrefetchHref({
		href: pagesRouteHref,
		basePath: __basePath,
		currentOrigin: window.location.origin
	}) ?? prefetchHref;
	const fullRouteHref = toCanonicalBrowserNavigationHref(routePrefetchHref, window.location.href, __basePath, __trailingSlash);
	const target = new URL(fullHref, window.location.href);
	if (target.origin === window.location.origin && target.pathname === window.location.pathname && target.search === window.location.search) return;
	if (mode === "auto" && priority === "low" && target.origin === window.location.origin && target.pathname === window.location.pathname && target.search !== window.location.search && target.hash !== "") return;
	const runPrefetch = () => {
		(async () => {
			if (hasLinkAppNavigationRuntime()) {
				if (isBotUserAgent(window.navigator?.userAgent ?? "")) return;
				const [navigation, [{ AppElementsWire }, rscCacheBusting, { resolveAppPrefetchRscRequest }, { APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL, APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL }, headersModule], hybridRouteOwner, routeManifestLoaded] = await Promise.all([
					loadNavigationModule(),
					loadAppPrefetchModules(),
					HAS_PAGES_ROUTER || HAS_CLIENT_REWRITES ? loadHybridClientRouteOwnerModule() : null,
					loadNavigationRuntimeRouteManifest()
				]);
				if (routeManifestLoaded === false) return;
				if (navigationEpoch !== linkPrefetchNavigationEpoch) return;
				const { getPrefetchInterceptionContext, getPrefetchCache, getPrefetchedUrls, getMountedSlotsHeader, createAppPrefetchRequestHeaders, discardLearningOnlyPrefetchCacheEntry, fetchRouteTreeGatedPrefetch, hasFreshLearningOnlyPrefetchCacheEntry, hasSearchAgnosticPrefetchShellForRoute, hasPrefetchCacheEntryForNavigation, prefetchRscResponse, prepareNavigationPrefetchSnapshot, promotePrefetchCacheEntryForNavigation, seedFullPrefetchFromVisitedResponse, hasNavigationFreshVisitedResponse, DYNAMIC_NAVIGATION_CACHE_TTL, PREFETCH_CACHE_TTL } = navigation;
				const { createRscRequestUrl } = rscCacheBusting;
				const { NEXT_ROUTER_PREFETCH_HEADER, NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, VINEXT_MOUNTED_SLOTS_HEADER } = headersModule;
				const hybridOwner = HAS_PAGES_ROUTER ? hybridRouteOwner.resolveHybridClientRouteOwner(prefetchHref, __basePath) : null;
				if (hybridOwner === "pages" || hybridOwner === "document") return;
				const rewrittenPrefetchHref = HAS_CLIENT_REWRITES ? hybridRouteOwner.resolveHybridClientRewriteHref(fullHref, __basePath) : null;
				const prefetchPolicyHref = rewrittenPrefetchHref ?? prefetchHref;
				const interceptionContext = getPrefetchInterceptionContext(fullHref);
				const mountedSlotsHeader = getMountedSlotsHeader();
				const autoPrefetch = mode === "auto" ? resolveAutoAppRoutePrefetch(prefetchPolicyHref, interceptionContext) : resolveFullAppRoutePrefetch();
				if (!autoPrefetch.shouldPrefetch) return;
				const isOptimisticRouteShellPrefetch = !autoPrefetch.cacheForNavigation;
				const hasSearchParams = new URL(fullHref, window.location.href).search !== "";
				const isAutomaticSearchParamShell = mode === "auto" && isOptimisticRouteShellPrefetch && hasSearchParams;
				const hasSearchAgnosticShell = isAutomaticSearchParamShell && (autoPrefetch.rendersDynamically === true || hasSearchAgnosticPrefetchShellForRoute(await createRscRequestUrl(fullHref, new Headers()), interceptionContext, mountedSlotsHeader));
				const headers = createAppPrefetchRequestHeaders({
					interceptionContext,
					fetchPriority: priority,
					prefetchKind: mode === "full" || mode === "full-after-shell" ? "full" : "auto",
					renderMode: isOptimisticRouteShellPrefetch ? hasSearchAgnosticShell ? APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL : isAutomaticSearchParamShell ? APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL : APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL : void 0
				});
				if (mountedSlotsHeader) headers.set(VINEXT_MOUNTED_SLOTS_HEADER, mountedSlotsHeader);
				const shouldSendSegmentPrefetchHeaders = isOptimisticRouteShellPrefetch || mode === "auto";
				const requiresRouteTreePrefetch = autoPrefetch.requiresRouteTreePrefetch === true;
				if ((__prefetchInlining || requiresRouteTreePrefetch) && mode === "auto" && autoPrefetch.cacheForNavigation) {
					headers.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
					headers.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "/__PAGE__");
				} else if (shouldSendSegmentPrefetchHeaders) {
					headers.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
					headers.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "1");
				}
				const { additionalRscUrls, rscUrl } = await resolveAppPrefetchRscRequest({
					fullHref,
					headers,
					rewrittenPrefetchHref
				});
				if (navigationEpoch !== linkPrefetchNavigationEpoch) return;
				const cacheKey = AppElementsWire.encodeCacheKey(rscUrl, interceptionContext);
				const prefetched = getPrefetchedUrls();
				if (autoPrefetch.dynamicStaleTime !== "full-prefetch" && hasFreshLearningOnlyPrefetchCacheEntry(rscUrl, interceptionContext)) {
					joinOwnedLinkPrefetch(getPrefetchCache().get(cacheKey)?.fetchPromise, owner);
					return;
				}
				if (autoPrefetch.cacheForNavigation) discardLearningOnlyPrefetchCacheEntry(rscUrl, interceptionContext, mountedSlotsHeader);
				const owned = createOwnedLinkPrefetch(owner);
				const fetchFullRscPayload = () => scheduleOwnedLinkPrefetch(owned, (signal) => fetchAppPrefetch(rscUrl, {
					headers,
					priority,
					signal
				}), priority);
				const fetchLoadingShellForReuse = async () => {
					const shellHeaders = createAppPrefetchRequestHeaders({
						interceptionContext,
						fetchPriority: priority,
						renderMode: APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL
					});
					shellHeaders.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
					shellHeaders.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "1");
					if (mountedSlotsHeader) shellHeaders.set(VINEXT_MOUNTED_SLOTS_HEADER, mountedSlotsHeader);
					const ownerLeaveCount = owner?.leaveCount;
					const shellRscUrl = await createRscRequestUrl(fullHref, shellHeaders);
					if (owner && owner.leaveCount !== ownerLeaveCount) return;
					const shellCacheKey = AppElementsWire.encodeCacheKey(shellRscUrl, interceptionContext);
					const shellCache = getPrefetchCache();
					let shellEntry = shellCache.get(shellCacheKey);
					if (shellEntry === void 0) {
						getPrefetchedUrls().add(shellCacheKey);
						const shellOwned = createOwnedLinkPrefetch(owner);
						const shellFetchPromise = scheduleOwnedLinkPrefetch(shellOwned, (signal) => fetchAppPrefetch(shellRscUrl, {
							headers: shellHeaders,
							priority,
							signal
						}), priority);
						trackOwnedLinkPrefetch(shellOwned, shellFetchPromise);
						prefetchRscResponse(shellRscUrl, shellFetchPromise, interceptionContext, mountedSlotsHeader, void 0, {
							cacheForNavigation: false,
							optimisticRouteShell: true,
							prefetchKind: "loading-shell"
						});
						shellEntry = shellCache.get(shellCacheKey);
					} else joinOwnedLinkPrefetch(shellEntry.fetchPromise, owner);
					await shellEntry?.pending?.catch(() => {});
				};
				const fetchAliasCacheHitProbe = async () => {
					const probeHeaders = createAppPrefetchRequestHeaders({
						interceptionContext,
						fetchPriority: priority,
						renderMode: APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL
					});
					probeHeaders.set(NEXT_ROUTER_PREFETCH_HEADER, "1");
					probeHeaders.set(NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, "1");
					if (mountedSlotsHeader) probeHeaders.set(VINEXT_MOUNTED_SLOTS_HEADER, mountedSlotsHeader);
					const ownerLeaveCount = owner?.leaveCount;
					const probeRscUrl = await createRscRequestUrl(fullHref, probeHeaders);
					if (owner && owner.leaveCount !== ownerLeaveCount) throw new DOMException("Prefetch is no longer wanted", "AbortError");
					return fetchAppPrefetch(probeRscUrl, {
						method: "HEAD",
						headers: probeHeaders,
						priority
					});
				};
				const onReuse = (entry, matchedCacheKey) => {
					joinOwnedLinkPrefetch(entry.fetchPromise, owner);
					if (autoPrefetch.dynamicStaleTime === "full-prefetch") promotePrefetchCacheEntryForNavigation(matchedCacheKey, entry);
				};
				const hasExactNavigationCacheEntry = autoPrefetch.cacheForNavigation && hasPrefetchCacheEntryForNavigation(rscUrl, interceptionContext, mountedSlotsHeader, { onReuse });
				if (hasExactNavigationCacheEntry || autoPrefetch.cacheForNavigation && hasPrefetchCacheEntryForNavigation(rscUrl, interceptionContext, mountedSlotsHeader, {
					additionalRscUrls,
					onReuse
				})) {
					if (!hasExactNavigationCacheEntry && !prefetched.has(cacheKey) && additionalRscUrls.length > 0 && autoPrefetch.prefetchShellFirst && mountedSlotsHeader === null) {
						prefetched.add(cacheKey);
						fetchAliasCacheHitProbe().then((response) => response.arrayBuffer()).catch(() => {});
					}
					return;
				}
				if (autoPrefetch.dynamicStaleTime === "full-prefetch" && seedFullPrefetchFromVisitedResponse(rscUrl, interceptionContext, mountedSlotsHeader, additionalRscUrls)) return;
				if (autoPrefetch.dynamicStaleTime !== "full-prefetch" && hasNavigationFreshVisitedResponse(rscUrl, interceptionContext, mountedSlotsHeader, additionalRscUrls)) return;
				prefetched.add(cacheKey);
				const gateViaRouteTree = (__prefetchInlining || requiresRouteTreePrefetch) && mode === "auto" && autoPrefetch.prefetchShellFirst;
				const gateViaExplicitSearchShell = mode === "full" && hasSearchParams && autoPrefetch.prefetchShellFirst && mountedSlotsHeader === null;
				const gateViaLoadingShell = (mode === "full-after-shell" || gateViaExplicitSearchShell) && autoPrefetch.prefetchShellFirst;
				const fetchPromise = autoPrefetch.cacheForNavigation && (gateViaRouteTree || gateViaLoadingShell) ? (async () => {
					if (gateViaLoadingShell) {
						await fetchLoadingShellForReuse();
						return fetchFullRscPayload();
					}
					return fetchRouteTreeGatedPrefetch({
						fetchFullRscPayload,
						fetchRouteTree: (routeTreeRscUrl, routeTreeHeaders) => scheduleOwnedLinkPrefetch(owned, (signal) => fetchAppPrefetch(routeTreeRscUrl, {
							headers: routeTreeHeaders,
							priority,
							signal
						}), priority),
						fullHref,
						headers,
						interceptionContext,
						mountedSlotsHeader
					});
				})() : fetchFullRscPayload();
				trackOwnedLinkPrefetch(owned, fetchPromise);
				if (!__prefetchInlining && mode === "full" && autoPrefetch.cacheForNavigation && autoPrefetch.prefetchShellFirst && mountedSlotsHeader === null && !gateViaExplicitSearchShell) fetchLoadingShellForReuse();
				prefetchRscResponse(rscUrl, fetchPromise, interceptionContext, mountedSlotsHeader, void 0, {
					cacheForNavigation: autoPrefetch.cacheForNavigation,
					fallbackTtlMs: autoPrefetch.fallbackTtl === "dynamic" ? DYNAMIC_NAVIGATION_CACHE_TTL : PREFETCH_CACHE_TTL,
					dynamicStaleTime: autoPrefetch.dynamicStaleTime,
					optimisticRouteShell: isOptimisticRouteShellPrefetch,
					prefetchKind: isOptimisticRouteShellPrefetch ? "loading-shell" : "navigation",
					prepareSnapshot: autoPrefetch.cacheForNavigation ? prepareNavigationPrefetchSnapshot : void 0,
					searchAgnosticShell: isAutomaticSearchParamShell && !hasSearchAgnosticShell
				});
			} else if (HAS_PAGES_ROUTER && window.__NEXT_DATA__) {
				const dataTarget = resolvePagesDataNavigationTarget(fullRouteHref, __basePath, { locale });
				if (dataTarget) {
					const middlewareDataHref = fullRouteHref === fullHref ? dataTarget.middlewareDataHref : getPagesMiddlewareDataHref(fullHref, __basePath, { locale }, fullRouteHref) ?? void 0;
					prefetchPagesData({
						...dataTarget,
						middlewareDataHref
					});
				} else {
					await markAppRouteDetectedOnPrefetch(fullHref, __basePath);
					const link = document.createElement("link");
					link.rel = "prefetch";
					link.href = fullHref;
					link.as = "document";
					document.head.appendChild(link);
				}
			}
		})().catch((error) => {
			console.error("[vinext] RSC prefetch setup error:", error);
		});
	};
	if (priority === "high" || hasLinkAppNavigationRuntime()) {
		runPrefetch();
		return;
	}
	(window.requestIdleCallback ?? ((fn) => setTimeout(fn, 100)))(runPrefetch);
}
async function promotePrefetchEntriesForNavigation(href) {
	if (typeof window === "undefined") return;
	if (!hasLinkAppNavigationRuntime()) return;
	const [{ getMountedSlotsHeader, getPrefetchCache, getPrefetchInterceptionContext, promotePrefetchCacheEntryForNavigation }, { parseRscRequestPath, stripRscCacheBustingSearchParam }, { AppElementsWire }] = await Promise.all([
		loadNavigationModule(),
		loadAppRscCacheBustingModule(),
		loadAppElementsModule()
	]);
	let target;
	const fullHref = toCanonicalBrowserNavigationHref(href, window.location.href, __basePath, __trailingSlash);
	try {
		target = new URL(fullHref, window.location.href);
	} catch {
		return;
	}
	const interceptionContext = getPrefetchInterceptionContext(fullHref);
	const mountedSlotsHeader = getMountedSlotsHeader();
	for (const [cacheKey, entry] of getPrefetchCache()) {
		if (entry.optimisticRouteShell === true) continue;
		if (entry.prefetchKind === "route-tree") continue;
		if ((entry.mountedSlotsHeader ?? null) !== mountedSlotsHeader) continue;
		const { interceptionContext: cacheKeyInterceptionContext, rscUrl } = AppElementsWire.decodeCacheKey(cacheKey);
		if (cacheKeyInterceptionContext !== interceptionContext) continue;
		let cached;
		try {
			cached = parseRscRequestPath(rscUrl);
		} catch {
			continue;
		}
		stripRscCacheBustingSearchParam(cached);
		if (cached.pathname === target.pathname && cached.search === target.search) promotePrefetchCacheEntryForNavigation(cacheKey, entry);
	}
}
/**
* Shared IntersectionObserver for viewport-based prefetching.
* All Link elements use the same observer to minimize resource usage.
*/
let sharedObserver = null;
const observedLinkPrefetches = /* @__PURE__ */ new WeakMap();
const visibleLinkPrefetches = /* @__PURE__ */ new Set();
const visibleAppPrefetchQueue = [];
let visibleAppPrefetchDrainScheduled = false;
const ownedLinkPrefetches = /* @__PURE__ */ new WeakMap();
/** Send an App Router prefetch request with the credentials and hints all stages share. */
function fetchAppPrefetch(url, init) {
	return fetch(url, {
		...init,
		credentials: "include",
		purpose: "prefetch"
	});
}
function createOwnedLinkPrefetch(owner) {
	if (owner === void 0) return void 0;
	return {
		owners: /* @__PURE__ */ new Set([owner]),
		requests: []
	};
}
function hasVisibleOwner(owned) {
	for (const owner of owned.owners) if (owner.isVisible) return true;
	return false;
}
function isOwnedLinkPrefetchWanted(owned) {
	if (owned.droppedAt !== void 0) return isAppPrefetchFetchClaimed(owned.claimable, owned.droppedAt);
	return isAppPrefetchFetchClaimed(owned.claimable) || hasVisibleOwner(owned);
}
function scheduleOwnedLinkPrefetch(owned, fetcher, priority) {
	if (owned && !isOwnedLinkPrefetchWanted(owned)) return Promise.reject(new DOMException("Prefetch is no longer wanted", "AbortError"));
	const request = scheduleAppPrefetchFetch(fetcher, priority, owned && (() => isOwnedLinkPrefetchWanted(owned)));
	owned?.requests.push(request);
	return request;
}
/**
* Registers the promise cached for `owned`, which reusing Links join. Owners
* are registered here, not in `createOwnedLinkPrefetch`, since a cache hit
* returns before sending anything.
*/
function trackOwnedLinkPrefetch(owned, fetchPromise) {
	if (owned === void 0) return;
	for (const owner of owned.owners) owner.ownedPrefetches.add(owned);
	owned.claimable = fetchPromise;
	ownedLinkPrefetches.set(fetchPromise, owned);
	const settle = (failed) => {
		ownedLinkPrefetches.delete(fetchPromise);
		for (const owner of owned.owners) {
			owner.ownedPrefetches.delete(owned);
			if (failed && owned.droppedAt !== void 0 && owner.isVisible) scheduleVisibleAppPrefetch(owner);
		}
		owned.owners.clear();
	};
	fetchPromise.then(() => settle(false), () => settle(true));
}
function joinOwnedLinkPrefetch(fetchPromise, owner) {
	const owned = fetchPromise && ownedLinkPrefetches.get(fetchPromise);
	if (!owned || owner === void 0) return;
	owned.owners.add(owner);
	owner.ownedPrefetches.add(owned);
}
/** Called when a Link leaves the viewport or unmounts. */
function releaseOwnedLinkPrefetches(instance) {
	instance.leaveCount += 1;
	for (const owned of instance.ownedPrefetches) {
		owned.owners.delete(instance);
		if (owned.droppedAt !== void 0 || hasVisibleOwner(owned)) continue;
		owned.droppedAt = getAppPrefetchFetchClaimSequence();
		if (isAppPrefetchFetchClaimed(owned.claimable)) continue;
		for (const request of owned.requests) cancelQueuedAppPrefetchFetch(request);
	}
	instance.ownedPrefetches.clear();
}
function drainVisibleAppPrefetchQueue() {
	visibleAppPrefetchDrainScheduled = false;
	while (true) {
		const instance = visibleAppPrefetchQueue.pop();
		if (!instance) return;
		instance.queuedViewportPrefetch = false;
		if (!instance.isVisible || instance.routerMode !== "app") continue;
		prefetchUrl(instance.href, instance.mode, "low", instance.pagesRouteHref, void 0, instance);
	}
}
function scheduleVisibleAppPrefetch(instance) {
	if (instance.queuedViewportPrefetch) return;
	instance.queuedViewportPrefetch = true;
	visibleAppPrefetchQueue.push(instance);
	if (visibleAppPrefetchDrainScheduled) return;
	visibleAppPrefetchDrainScheduled = true;
	queueMicrotask(drainVisibleAppPrefetchQueue);
}
function setVisibleLinkPrefetch(instance, isVisible) {
	instance.isVisible = isVisible;
	if (isVisible) {
		visibleLinkPrefetches.add(instance);
		if (instance.routerMode === "pages" && instance.viewportPrefetched) return;
		if (instance.routerMode === "app") scheduleVisibleAppPrefetch(instance);
		else prefetchUrl(instance.href, instance.mode, "low", instance.pagesRouteHref, instance.locale);
		instance.viewportPrefetched = true;
	} else {
		visibleLinkPrefetches.delete(instance);
		releaseOwnedLinkPrefetches(instance);
	}
}
let visibleLinkPingRuntime = null;
function registerVisibleLinkPing() {
	if (typeof window === "undefined") return;
	const functions = visibleLinkPingRuntime?.functions;
	if (visibleLinkPingRuntime !== null && Reflect.get(window, NAVIGATION_RUNTIME_KEY) === visibleLinkPingRuntime && typeof functions === "object" && functions !== null && Reflect.get(functions, "pingVisibleLinks") === pingVisibleLinkPrefetches) return;
	visibleLinkPingRuntime = registerNavigationRuntimeFunctions({ pingVisibleLinks: pingVisibleLinkPrefetches });
}
function pingVisibleLinkPrefetches() {
	for (const instance of visibleLinkPrefetches) if (instance.isVisible && instance.routerMode === "app") scheduleVisibleAppPrefetch(instance);
}
function getSharedObserver() {
	if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return null;
	if (sharedObserver) return sharedObserver;
	sharedObserver = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			const instance = observedLinkPrefetches.get(entry.target);
			if (!instance) continue;
			setVisibleLinkPrefetch(instance, entry.isIntersecting || entry.intersectionRatio > 0);
		}
	}, { rootMargin: "250px" });
	return sharedObserver;
}
function getDefaultLocale() {
	if (typeof window !== "undefined") return window.__VINEXT_DEFAULT_LOCALE__;
	return getI18nContext()?.defaultLocale;
}
function getCurrentLocale() {
	if (typeof window !== "undefined") {
		const domainLocales = getDomainLocales();
		return getCurrentBrowserLocale({
			basePath: __basePath,
			domainLocales,
			hostname: domainLocales?.length ? getCurrentHostname() : void 0
		});
	}
	return getI18nContext()?.locale;
}
function getDomainLocales() {
	if (typeof window !== "undefined") return window.__NEXT_DATA__?.domainLocales;
	return getI18nContext()?.domainLocales;
}
function getCurrentHostname() {
	if (typeof window !== "undefined") return window.location.hostname;
	return getI18nContext()?.hostname;
}
function getDomainLocaleHref(href, locale) {
	return getDomainLocaleUrl(href, locale, {
		basePath: __basePath,
		currentHostname: getCurrentHostname(),
		domainItems: getDomainLocales()
	});
}
function addLocalePrefixForRoot(href, locale) {
	if (href !== "/" && !href.startsWith("/?") && !href.startsWith("/#")) return;
	let parsed;
	try {
		parsed = new URL(href, "http://vinext.local");
	} catch {
		return;
	}
	if (parsed.origin !== "http://vinext.local" || parsed.pathname !== "/") return;
	return `/${locale}${parsed.search}${parsed.hash}`;
}
/**
* Apply locale prefix to a URL path based on the locale prop.
* - locale="fr" → prepend /fr (unless it already has a locale prefix)
* - locale={false} → use the href as-is (no locale prefix, link to default)
* - locale=undefined → use current locale (href as-is in most cases)
*/
function applyLocaleToHref(href, locale) {
	if (locale === false) return href;
	const resolvedLocale = locale ?? getCurrentLocale();
	if (resolvedLocale === void 0) return href;
	if (isAbsoluteOrProtocolRelativeUrl(href)) return href;
	const domainLocaleHref = getDomainLocaleHref(href, resolvedLocale);
	if (domainLocaleHref) return domainLocaleHref;
	const defaultLocale = getDefaultLocale() ?? "";
	if (resolvedLocale.toLowerCase() === defaultLocale.toLowerCase()) {
		const localeRootHref = addLocalePrefixForRoot(href, resolvedLocale);
		if (localeRootHref) return localeRootHref;
	}
	return addLocalePrefix(href, resolvedLocale, defaultLocale);
}
/** Resolve a dynamic route pattern to the concrete URL used for prefetching. */
function resolveConcreteRouteHref(href, as) {
	if (typeof as !== "string") return null;
	return interpolateDynamicRouteHref(href, as)?.href || null;
}
/** Point Link's internal anchor ref and the user's ref at the same node. */
function setAnchorRefs(internalRef, ref, node) {
	internalRef.current = node;
	if (typeof ref === "function") ref(node);
	else if (ref) ref.current = node;
}
const Link = forwardRef(function Link({ href, as, replace = false, prefetch: prefetchProp, scroll = true, shallow = false, children: childrenProp, onClick, onMouseEnter, onTouchStart, onNavigate, unstable_dynamicOnHover = false, legacyBehavior = false, passHref = false, transitionTypes: _transitionTypes, locale, ...anchorProps }, forwardedRef) {
	const pagesRouter = useContext(RouterContext);
	const hrefStr = resolvePagesLinkValue(href, pagesRouter);
	const asHref = as === void 0 ? void 0 : resolvePagesLinkValue(as, pagesRouter);
	let children = childrenProp;
	if (legacyBehavior && (typeof childrenProp === "string" || typeof childrenProp === "number")) children = React.createElement("a", null, childrenProp);
	const hrefForImplicitInterpolation = isAbsoluteOrProtocolRelativeUrl(hrefStr) ? hrefStr.startsWith("//") ? null : toSameOriginAppPath(hrefStr, __basePath) : hrefStr;
	const implicitDynamicRouteHref = HAS_PAGES_ROUTER && pagesRouter !== null && asHref === void 0 && hrefForImplicitInterpolation !== null ? resolveDynamicRouteHref(hrefForImplicitInterpolation) : null;
	const pagesAsHref = asHref ?? implicitDynamicRouteHref?.as;
	const unresolvedHref = pagesAsHref ?? hrefStr;
	const resolvedHref = unresolvedHref.startsWith("#") && !hasLinkAppNavigationRuntime() ? resolvePagesQueryOnlyHref(unresolvedHref) : unresolvedHref;
	const concreteRouteHref = HAS_PAGES_ROUTER ? resolveConcreteRouteHref(hrefForImplicitInterpolation ?? hrefStr, pagesAsHref) : null;
	const routeHrefRaw = hrefStr;
	const prefetchRouteHrefRaw = concreteRouteHref ?? routeHrefRaw;
	const hasPagesHrefAsPair = HAS_PAGES_ROUTER && pagesAsHref !== void 0 && pagesAsHref !== routeHrefRaw;
	const isDangerous = isDangerousScheme(resolvedHref);
	const isRouteDangerous = isDangerousScheme(prefetchRouteHrefRaw);
	const isPrefetchDangerous = isDangerous || pagesRouter !== null && isRouteDangerous;
	const localizedHref = applyLocaleToHref(isDangerous ? "/" : resolvedHref, locale);
	const normalizedHref = normalizePathTrailingSlash(localizedHref, __trailingSlash);
	const normalizedRouteHref = hasPagesHrefAsPair ? normalizePathTrailingSlash(applyLocaleToHref(isRouteDangerous ? "/" : prefetchRouteHrefRaw, locale), __trailingSlash) : normalizedHref;
	const fullHref = normalizePathTrailingSlash(withBasePath(normalizedHref, __basePath), __trailingSlash);
	if (isServer && !legacyBehavior && !isDangerous) return /* @__PURE__ */ jsx(LinkStatusContext.Provider, {
		value: { pending: false },
		children: /* @__PURE__ */ jsx("a", {
			href: fullHref,
			...anchorProps,
			children
		})
	});
	const [pending, setPending] = useState(false);
	const pendingPagesIntentPrefetchRef = useRef(null);
	const setPendingRef = useRef(setPending);
	useEffect(() => {
		const setter = setPendingRef.current;
		return () => {
			pendingPagesIntentPrefetchRef.current?.();
			pendingPagesIntentPrefetchRef.current = null;
			if (setter) clearLinkForCurrentNavigation(setter);
		};
	}, []);
	const internalRef = useRef(null);
	const prefetchRouterMode = getLinkPrefetchRouterMode();
	const isShallowPagesLink = prefetchRouterMode === "pages" && shallow;
	const effectivePrefetchProp = isShallowPagesLink ? false : prefetchProp;
	const prefetchMode = resolveLinkPrefetchMode(effectivePrefetchProp, isPrefetchDangerous);
	const shouldViewportPrefetch = canLinkPrefetch({
		nodeEnv: process.env.NODE_ENV,
		prefetch: effectivePrefetchProp,
		isDangerous: isPrefetchDangerous
	});
	const setRefs = useCallback((node) => setAnchorRefs(internalRef, forwardedRef, node), [forwardedRef]);
	useLayoutEffect(() => {
		if (!shouldViewportPrefetch || typeof window === "undefined") return;
		const node = internalRef.current;
		if (!node) return;
		const hrefToPrefetch = isAbsoluteOrProtocolRelativeUrl(normalizedHref) ? getLinkPrefetchHref({
			href: normalizedHref,
			basePath: __basePath,
			currentOrigin: window.location.origin
		}) : normalizedHref;
		if (hrefToPrefetch == null) return;
		const observer = getSharedObserver();
		if (!observer) return;
		registerVisibleLinkPing();
		const instance = {
			href: hrefToPrefetch,
			isVisible: false,
			locale,
			mode: prefetchMode,
			ownedPrefetches: /* @__PURE__ */ new Set(),
			leaveCount: 0,
			pagesRouteHref: normalizedRouteHref === normalizedHref ? void 0 : getLinkPrefetchHref({
				href: normalizedRouteHref,
				basePath: __basePath,
				currentOrigin: window.location.origin
			}) ?? void 0,
			queuedViewportPrefetch: false,
			routerMode: prefetchRouterMode,
			viewportPrefetched: false
		};
		observedLinkPrefetches.set(node, instance);
		observer.observe(node);
		return () => {
			observer.unobserve(node);
			observedLinkPrefetches.delete(node);
			visibleLinkPrefetches.delete(instance);
			instance.isVisible = false;
			releaseOwnedLinkPrefetches(instance);
		};
	}, [
		shouldViewportPrefetch,
		prefetchMode,
		prefetchRouterMode,
		normalizedHref,
		normalizedRouteHref,
		locale
	]);
	const prefetchOnIntent = useCallback(() => {
		if (isShallowPagesLink || !canLinkIntentPrefetch({
			nodeEnv: process.env.NODE_ENV,
			prefetch: effectivePrefetchProp,
			isDangerous: isPrefetchDangerous,
			routerMode: prefetchRouterMode
		})) return;
		const intentMode = unstable_dynamicOnHover ? "full-after-shell" : prefetchMode;
		if (unstable_dynamicOnHover && internalRef.current) {
			const instance = observedLinkPrefetches.get(internalRef.current);
			if (instance) instance.mode = "full-after-shell";
			promotePrefetchEntriesForNavigation(normalizedHref);
		}
		prefetchUrl(normalizedHref, intentMode, "high", normalizedRouteHref === normalizedHref ? void 0 : normalizedRouteHref, locale);
	}, [
		effectivePrefetchProp,
		isPrefetchDangerous,
		isShallowPagesLink,
		prefetchMode,
		prefetchRouterMode,
		normalizedHref,
		normalizedRouteHref,
		locale,
		unstable_dynamicOnHover
	]);
	const schedulePrefetchOnIntent = useCallback(() => {
		if (prefetchRouterMode !== "pages" || typeof window.requestAnimationFrame !== "function") {
			prefetchOnIntent();
			return;
		}
		pendingPagesIntentPrefetchRef.current?.();
		const frame = window.requestAnimationFrame(() => {
			pendingPagesIntentPrefetchRef.current = null;
			prefetchOnIntent();
		});
		pendingPagesIntentPrefetchRef.current = () => window.cancelAnimationFrame(frame);
	}, [prefetchOnIntent, prefetchRouterMode]);
	const handleMouseEnter = useCallback((e) => {
		onMouseEnter?.(e);
		schedulePrefetchOnIntent();
	}, [onMouseEnter, schedulePrefetchOnIntent]);
	const handleTouchStart = useCallback((e) => {
		onTouchStart?.(e);
		schedulePrefetchOnIntent();
	}, [onTouchStart, schedulePrefetchOnIntent]);
	const handleClick = async (e, options = {}) => {
		pendingPagesIntentPrefetchRef.current?.();
		pendingPagesIntentPrefetchRef.current = null;
		if (!options.skipLinkOnClick && onClick) onClick(e);
		if (e.defaultPrevented) return;
		if (e.currentTarget.hasAttribute("download")) return;
		if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		if (e.currentTarget.target && e.currentTarget.target !== "_self") return;
		let navigateHref = normalizedHref;
		if (isAbsoluteOrProtocolRelativeUrl(resolvedHref)) {
			const localPath = toSameOriginAppPath(resolvedHref, __basePath);
			if (localPath == null) {
				if (replace) {
					e.preventDefault();
					window.location.replace(resolvedHref);
				}
				return;
			}
			navigateHref = localPath;
		}
		e.preventDefault();
		const hasAppNavigationRuntime = hasLinkAppNavigationRuntime();
		const pagesNavigateHref = HAS_PAGES_ROUTER && resolvedHref.startsWith("?") ? resolvePagesLinkNavigationHref(resolvedHref, locale) : navigateHref;
		const pagesAsForLink = hasPagesHrefAsPair ? pagesNavigateHref : void 0;
		const pagesHrefForLink = pagesAsForLink === void 0 ? pagesNavigateHref : routeHrefRaw;
		const absoluteFullHref = toCanonicalBrowserNavigationHref(hasAppNavigationRuntime ? navigateHref : pagesNavigateHref, window.location.href, __basePath, __trailingSlash);
		if (onNavigate) try {
			const navUrl = new URL(absoluteFullHref, window.location.origin);
			let prevented = false;
			const navEvent = {
				url: navUrl,
				preventDefault() {
					prevented = true;
				},
				get defaultPrevented() {
					return prevented;
				}
			};
			onNavigate(navEvent);
			if (navEvent.defaultPrevented) return;
		} catch {}
		const hybridOwner = (HAS_PAGES_ROUTER && hasAppNavigationRuntime ? loadedHybridClientRouteOwnerModule ?? await loadHybridClientRouteOwnerModule() : null)?.resolveHybridClientRouteOwner(navigateHref, __basePath);
		if (HAS_PAGES_ROUTER && hasAppNavigationRuntime && ["pages", "document"].includes(hybridOwner ?? "")) {
			if (replace) window.location.replace(absoluteFullHref);
			else window.location.assign(absoluteFullHref);
			return;
		}
		if (hasAppNavigationRuntime) {
			const { navigateClientSide } = loadedNavigationModule ?? await loadNavigationModule();
			const setter = setPendingRef.current;
			if (setter) setLinkForCurrentNavigation(setter);
			setPending(true);
			React.startTransition(() => {
				navigateClientSide(navigateHref, replace ? "replace" : "push", scroll, false).finally(() => {
					setPending(false);
					if (setter) clearLinkForCurrentNavigation(setter);
				});
			});
			return;
		} else if (HAS_PAGES_ROUTER) {
			const Router = window.next?.appDir === true ? void 0 : window.next?.router;
			const pagesRouter = Router && "reload" in Router ? Router : void 0;
			await navigatePagesRouterLinkWithFallback({
				router: pagesRouter,
				loadRouter: async () => (await import("next/router")).default,
				navigation: {
					href: pagesHrefForLink,
					as: pagesAsForLink,
					replace,
					scroll,
					shallow,
					locale,
					interpolateDynamicRoute: resolvedHref.startsWith("?")
				},
				fallback: () => applyPagesNavigationFallback(absoluteFullHref, replace)
			});
		} else if (replace) window.location.replace(absoluteFullHref);
		else window.location.assign(absoluteFullHref);
	};
	const linkStatusValue = React.useMemo(() => ({ pending }), [pending]);
	if (isDangerous) {
		if (process.env.NODE_ENV !== "production") console.warn(`<Link> blocked dangerous href: ${resolvedHref}`);
		const handleDangerousClick = (event) => {
			if (onClick) onClick(event);
			reportBlockedDangerousNavigation();
		};
		if (legacyBehavior) {
			const child = React.Children.only(children);
			const childOnClick = child.props.onClick;
			const childRef = child.props.ref;
			const setDangerousRefs = (node) => setAnchorRefs(internalRef, childRef, node);
			const dangerousChild = React.cloneElement(child, {
				ref: setDangerousRefs,
				onClick: (event) => {
					if (childOnClick) childOnClick(event);
					reportBlockedDangerousNavigation();
				}
			});
			return /* @__PURE__ */ jsx(LinkStatusContext.Provider, {
				value: linkStatusValue,
				children: dangerousChild
			});
		}
		return /* @__PURE__ */ jsx(LinkStatusContext.Provider, {
			value: linkStatusValue,
			children: /* @__PURE__ */ jsx("a", {
				ref: setRefs,
				onClick: handleDangerousClick,
				onMouseEnter: handleMouseEnter,
				onTouchStart: handleTouchStart,
				...anchorProps,
				children
			})
		});
	}
	if (legacyBehavior) {
		const child = React.Children.only(children);
		if (process.env.NODE_ENV !== "production") {
			if (onClick) console.warn(`"onClick" was passed to <Link> with \`href\` of \`${resolveHref(href)}\` but "legacyBehavior" was set. The legacy behavior requires onClick be set on the child of next/link`);
			if (onMouseEnter) console.warn(`"onMouseEnter" was passed to <Link> with \`href\` of \`${resolveHref(href)}\` but "legacyBehavior" was set. The legacy behavior requires onMouseEnter be set on the child of next/link`);
		}
		const childPropsExisting = child.props;
		const childHasOwnHref = child.type === "a" ? "href" in childPropsExisting : false;
		const shouldForwardHref = passHref || child.type === "a" && !childHasOwnHref;
		const childOnClick = childPropsExisting.onClick;
		const childOnMouseEnter = childPropsExisting.onMouseEnter;
		const childOnTouchStart = childPropsExisting.onTouchStart;
		const childRef = childPropsExisting.ref;
		const setLegacyRefs = (node) => setAnchorRefs(internalRef, childRef, node);
		const clonedProps = {
			ref: setLegacyRefs,
			onClick: (event) => {
				if (childOnClick) childOnClick(event);
				if (event.defaultPrevented) return;
				return handleClick(event, { skipLinkOnClick: true });
			},
			onMouseEnter: (event) => {
				if (childOnMouseEnter) childOnMouseEnter(event);
				prefetchOnIntent();
			},
			onTouchStart: (event) => {
				if (childOnTouchStart) childOnTouchStart(event);
				prefetchOnIntent();
			}
		};
		if (shouldForwardHref) clonedProps.href = fullHref;
		const clonedChild = React.cloneElement(child, clonedProps);
		return /* @__PURE__ */ jsx(LinkStatusContext.Provider, {
			value: linkStatusValue,
			children: clonedChild
		});
	}
	return /* @__PURE__ */ jsx(LinkStatusContext.Provider, {
		value: linkStatusValue,
		children: /* @__PURE__ */ jsx("a", {
			ref: setRefs,
			href: fullHref,
			onClick: handleClick,
			onMouseEnter: handleMouseEnter,
			onTouchStart: handleTouchStart,
			...anchorProps,
			children
		})
	});
});
//#endregion
export { canAutoPrefetchFullAppRoute, Link as default, resolveAutoAppRoutePrefetch, resolveLinkPrefetchMode, useLinkStatus };
