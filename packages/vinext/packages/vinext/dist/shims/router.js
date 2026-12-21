import { isUnknownRecord } from "../utils/record.js";
import { execConfigSource } from "../config/config-source.js";
import { parseCookieHeader } from "../utils/parse-cookie.js";
import { isExternalUrl } from "../utils/external-url.js";
import { hasBasePath, removeTrailingSlash, stripBasePath } from "../utils/base-path.js";
import { substituteDestinationParams } from "../config/destination-params.js";
import { sortRoutes, splitPathSegments } from "../routing/utils.js";
import { assertSafeNavigationUrl } from "./url-safety.js";
import { addLocalePrefix, getDomainLocaleUrl, getLocalePathPrefix } from "../utils/domain-locale.js";
import { AppRouterContext } from "./internal/app-router-context.js";
import { RouterContext } from "./internal/router-context.js";
import { applyVinextLocaleGlobals, extractVinextNextDataJson, parseVinextNextDataJson } from "../client/vinext-next-data.js";
import { isValidModulePath } from "../client/validate-module-path.js";
import { matchRoutePattern, routePattern, routePatternParts } from "../routing/route-pattern.js";
import { NEXT_DEPLOYMENT_ID_HEADER, getDeploymentId } from "../utils/deployment-id.js";
import { dedupedPagesDataFetch, evictPagesDataCache, fetchCachedPagesData, fetchStaticPagesData, getPagesStaticDataCache } from "./internal/pages-data-fetch-dedup.js";
import { getPagesMiddlewareDataHref, matchesPagesMiddlewarePath, prefetchPagesData, resolvePagesDataNavigationTarget } from "./internal/pages-data-target.js";
import { getPagesRouterComponentsMap } from "./internal/pages-router-components.js";
import { markAppRouteDetectedOnPrefetch } from "./internal/app-route-detection.js";
import { resolveDirectHybridClientRouteOwner } from "./internal/hybrid-client-route-owner-direct.js";
import { installWindowNext } from "../client/window-next.js";
import { getWindowOrigin, isAbsoluteOrProtocolRelativeUrl, isAbsoluteUrl, isHashOnlyBrowserUrlChange, normalizePathTrailingSlash, toBrowserNavigationHref, toSameOriginAppPath, toSameOriginPath, withBasePath } from "./url-utils.js";
import { addQueryParam, mergeRewriteQuery, mergeRouteParamsIntoQuery, parseQueryString } from "../utils/query.js";
import { disableSmoothScrollDuringRouteTransition } from "./disable-smooth-scroll.js";
import { scrollToHashTarget } from "./hash-scroll.js";
import { installPagesRouterRuntime, setPagesRouterPopStateHandler, setStampInitialHistoryState } from "./pages-router-runtime.js";
import { interpolateDynamicRouteHref, resolveDynamicRouteHref } from "./internal/interpolate-as.js";
import { formatUrlObject, formatUrlObjectWithValidation } from "./internal/format-url-object.js";
import { normalizeRouterHref, resolvePagesRouterHref } from "./internal/normalize-router-href.js";
import { getCurrentRoutePathnameForWarning } from "./internal/route-pattern-for-warning.js";
import { getCurrentBrowserLocale } from "./client-locale.js";
import { clientRewriteAppendsParams } from "../client/client-rewrite-params.js";
import { Component, Fragment, StrictMode, createElement, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
//#region src/shims/router.ts
/**
* next/router shim
*
* Provides useRouter() hook and Router singleton for Pages Router.
* Backed by the browser History API. Supports client-side navigation
* by fetching new page data and re-rendering the React root.
*/
/** basePath from next.config.js, injected by the plugin at build time */
const __basePath = process.env.__NEXT_ROUTER_BASEPATH ?? "";
/** trailingSlash from next.config.js, injected by the plugin at build time */
const __trailingSlash = process.env.__VINEXT_TRAILING_SLASH === "true";
/** experimental.scrollRestoration from next.config.js, injected by the plugin at build time */
const __scrollRestoration = process.env.__NEXT_SCROLL_RESTORATION === "true";
const noopCommit = () => {};
const SCROLL_RESTORE_MAX_FRAMES = 60;
const SCROLL_RESTORE_TOLERANCE_PX = 1;
/**
* A version of useLayoutEffect that doesn't warn during SSR.
* `wrapWithRouterContext` is shared with the server-side Pages Router render
* path, where a raw useLayoutEffect would log React's "useLayoutEffect does
* nothing on the server" warning on every render. Same pattern as
* `shims/image.tsx`; Next.js only runs the commit callback on the client.
*/
const useNonWarningLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
var PagesRouterCommitBoundary = class extends Component {
	componentDidCatch(error) {
		this.props.onError(error);
	}
	render() {
		return createElement(PagesRouterCommitBoundaryHelper, { onCommit: this.props.onCommit }, this.props.children);
	}
};
function PagesRouterCommitBoundaryHelper({ children, onCommit }) {
	useNonWarningLayoutEffect(() => {
		onCommit();
	}, [onCommit]);
	return createElement(Fragment, null, children);
}
function renderPagesRouterElement(element, scroll) {
	const root = window.__VINEXT_ROOT__;
	if (!root) return Promise.resolve();
	cancelPreviousRenderCommit();
	return new Promise((resolve, reject) => {
		const cancel = () => {
			if (routerRuntimeState.cancelPendingRenderCommit === cancel) routerRuntimeState.cancelPendingRenderCommit = null;
			reject(new NavigationCancelledError("superseded"));
		};
		routerRuntimeState.cancelPendingRenderCommit = cancel;
		const clearIfCurrent = () => {
			if (routerRuntimeState.cancelPendingRenderCommit === cancel) routerRuntimeState.cancelPendingRenderCommit = null;
		};
		const isCurrent = () => routerRuntimeState.cancelPendingRenderCommit === cancel;
		const scrollHandler = async () => {
			if (scroll) await restorePagesRouterScrollPosition(scroll, isCurrent);
		};
		root.render(wrapWithRouterContext(element, () => {
			(async () => {
				if (!isCurrent()) return;
				try {
					await scrollHandler();
					if (!isCurrent()) return;
					clearIfCurrent();
					resolve();
				} catch (err) {
					clearIfCurrent();
					reject(err);
				}
			})();
		}, (error) => {
			clearIfCurrent();
			reject(error);
		}));
		if (!hasBrowserDocument()) {
			clearIfCurrent();
			resolve();
		}
	});
}
function hasBrowserDocument() {
	return typeof document !== "undefined" && document.documentElement !== void 0;
}
async function restorePagesRouterScrollPosition(scroll, shouldContinue) {
	if (!shouldContinue()) return;
	scrollToPagesRouterPosition(scroll);
	if (isAtScrollPosition(scroll)) return;
	let previousScrollPosition = getWindowScrollPosition();
	for (let frame = 0; frame < SCROLL_RESTORE_MAX_FRAMES; frame += 1) {
		await waitForNextAnimationFrame();
		if (!shouldContinue()) return;
		scrollToPagesRouterPosition(scroll);
		if (isAtScrollPosition(scroll)) return;
		const currentScrollPosition = getWindowScrollPosition();
		if (currentScrollPosition.x === previousScrollPosition.x && currentScrollPosition.y === previousScrollPosition.y) break;
		previousScrollPosition = currentScrollPosition;
	}
}
function scrollToPagesRouterPosition({ x, y }) {
	if (!hasBrowserDocument()) {
		window.scrollTo(x, y);
		return;
	}
	disableSmoothScrollDuringRouteTransition(() => {
		window.scrollTo(x, y);
	});
}
function isAtScrollPosition({ x, y }) {
	return Math.abs(window.scrollX - x) <= SCROLL_RESTORE_TOLERANCE_PX && Math.abs(window.scrollY - y) <= SCROLL_RESTORE_TOLERANCE_PX;
}
function waitForNextAnimationFrame() {
	return new Promise((resolve) => {
		if (typeof requestAnimationFrame === "function") {
			requestAnimationFrame(() => resolve());
			return;
		}
		setTimeout(resolve, 16);
	});
}
function canUseSessionStorageForScrollRestoration() {
	if (typeof window === "undefined") return false;
	try {
		const key = "__next";
		window.sessionStorage.setItem(key, key);
		window.sessionStorage.removeItem(key);
		return true;
	} catch {
		return false;
	}
}
const manualScrollRestoration = __scrollRestoration && typeof window !== "undefined" && window.next?.appDir !== true && "scrollRestoration" in window.history && canUseSessionStorageForScrollRestoration();
function installManualScrollRestoration() {
	if (manualScrollRestoration) window.history.scrollRestoration = "manual";
}
function createRouterEvents() {
	const listeners = /* @__PURE__ */ new Map();
	return {
		on(event, handler) {
			if (!listeners.has(event)) listeners.set(event, /* @__PURE__ */ new Set());
			listeners.get(event).add(handler);
		},
		off(event, handler) {
			listeners.get(event)?.delete(handler);
		},
		emit(event, ...args) {
			listeners.get(event)?.forEach((handler) => handler(...args));
		}
	};
}
const PAGES_ROUTER_RUNTIME_STATE_KEY = Symbol.for("vinext.pagesRouter.runtimeState");
function createPagesRouterRuntimeState() {
	return {
		events: createRouterEvents(),
		historyKeyCounter: 0,
		navigationId: 0,
		activeAbortController: null,
		activeNavigationEvent: null,
		cancelPendingRenderCommit: null,
		lastPathnameAndSearch: typeof window !== "undefined" ? window.location.pathname + window.location.search : "",
		lastHash: typeof window !== "undefined" ? window.location.hash : "",
		isFirstPopStateEvent: true,
		routerDidNavigate: false,
		deprecatedEventBridgeInstalled: false,
		pagesRouterReady: typeof window === "undefined" || !shouldDeferInitialPagesRouterReady()
	};
}
function getPagesRouterRuntimeState() {
	if (typeof window === "undefined") return createPagesRouterRuntimeState();
	const globalObject = window;
	const existing = globalObject[PAGES_ROUTER_RUNTIME_STATE_KEY];
	if (existing) return existing;
	const state = createPagesRouterRuntimeState();
	globalObject[PAGES_ROUTER_RUNTIME_STATE_KEY] = state;
	return state;
}
const routerRuntimeState = getPagesRouterRuntimeState();
const routerEvents = routerRuntimeState.events;
function getPagesRouterRuntimeComponents() {
	const existing = routerRuntimeState.components;
	if (existing) return existing;
	const components = {
		CommitBoundary: PagesRouterCommitBoundary,
		Provider: PagesRouterProvider
	};
	routerRuntimeState.components = components;
	return components;
}
function resolvePagesUrlPath(formatted) {
	if (typeof window === "undefined") return formatted;
	const routePathname = window.__NEXT_DATA__?.page ?? stripBasePath(window.location.pathname, __basePath);
	const visibleAsPath = stripBasePath(window.location.pathname, __basePath) + window.location.search;
	return resolvePagesRouterHref(formatted, {
		pathname: routePathname,
		asPath: formatted.startsWith("#") ? visibleAsPath : routePathname
	}, __basePath);
}
function hasUrlObjectAuthority(url) {
	return Boolean(url.host || url.hostname || url.slashes);
}
function resolveUrl(url, resolveQueryFromRoute = false) {
	if (typeof url === "string") return url;
	const formatted = formatUrlObject(url);
	if (url.protocol || hasUrlObjectAuthority(url) || url.pathname) return resolvePagesUrlPath(formatted);
	const visiblePathname = typeof window === "undefined" ? "/" : stripBasePath(window.location.pathname, __basePath);
	const routePathname = typeof window === "undefined" ? void 0 : window.__NEXT_DATA__?.page;
	const matchingDynamicRoute = resolveQueryFromRoute && formatted.startsWith("?") && routePathname && extractRouteParamNames(routePathname).length > 0 && extractRouteParamsFromPath(routePathname, removeNavigationLocalePrefix(visiblePathname)) !== null ? routePathname : void 0;
	return resolvePagesUrlPath((typeof window === "undefined" ? "/" : matchingDynamicRoute ?? (formatted ? visiblePathname : routePathname ?? visiblePathname)) + (formatted.startsWith("#") && typeof window !== "undefined" ? window.location.search : "") + formatted);
}
function toPreparedSameOriginPath(url) {
	const appPath = toSameOriginAppPath(url, __basePath);
	if (appPath !== null) return appPath;
	if (!isAbsoluteUrl(url)) return null;
	const localPath = toSameOriginPath(url);
	if (localPath === null) return null;
	const parsed = new URL(url);
	return parsed.username || parsed.password ? null : localPath;
}
/** Next.js only strips a same-origin URL when the origin is a literal prefix. */
function credentialedSameOriginHref(url) {
	if (!url) return void 0;
	const href = resolveUrl(url);
	try {
		const parsed = new URL(href, window.location.href);
		if (!parsed.username && !parsed.password) return void 0;
	} catch {
		return;
	}
	return toSameOriginPath(href) !== null ? href : void 0;
}
function hasUrlObjectQuery(url) {
	return typeof url.query === "string" ? url.query.length > 0 : url.query !== null && typeof url.query === "object" && Object.keys(url.query).length > 0;
}
function inheritsVisiblePath(url) {
	return !url.pathname && (hasUrlObjectQuery(url) || typeof url.search === "string" && url.search.length > 0 || typeof url.hash === "string" && url.hash.length > 0);
}
function prepareUrl(url) {
	const routePathname = getCurrentRoutePathnameForWarning();
	if (typeof url === "string") {
		const normalized = normalizeRouterHref(url, routePathname);
		return normalized === url ? url : resolvePagesUrlPath(normalized);
	}
	const formatted = formatUrlObjectWithValidation(url);
	const normalized = normalizeRouterHref(formatted, routePathname);
	if (normalized === formatted) return url;
	if (!hasUrlObjectAuthority(url) && (url.protocol || url.pathname)) return resolvePagesUrlPath(normalized);
	if (!url.pathname && normalized.startsWith("#")) return {
		...url,
		hash: normalized
	};
	return normalized;
}
/**
* Next.js's internal `_h` replacement receives browser-visible URLs, which may
* already contain basePath and a locale prefix. Convert those back to app
* paths before the normal history/data URL builders run; otherwise basePath is
* added twice and locale-domain routing can turn a same-document hydration
* update into an external navigation.
*/
function normalizeHydrationNavigationUrl(url) {
	try {
		const parsed = new URL(url, window.location.href);
		const origin = getWindowOrigin();
		if (!origin || parsed.origin !== origin) return url;
		return stripBasePath(parsed.pathname, __basePath) + parsed.search + parsed.hash;
	} catch {
		return url;
	}
}
var HrefInterpolationError = class extends Error {};
function getHrefInterpolationError(href, routePattern, query) {
	const missingParams = routePatternParts(routePattern).filter((part) => part.startsWith(":") && !part.endsWith("*")).map((part) => part.slice(1, part.endsWith("+") ? -1 : void 0)).filter((paramName) => {
		const value = query[paramName];
		return value === void 0 || value === "" || Array.isArray(value) && value.length === 0;
	});
	return missingParams.length > 0 ? new HrefInterpolationError(`The provided \`href\` (${href}) value is missing query values (${missingParams.join(", ")}) to be interpolated properly. Read more: https://nextjs.org/docs/messages/href-interpolation-failed`) : null;
}
function resolveCurrentDynamicRoute(resolved, displayHref) {
	if (typeof window === "undefined") return null;
	const routePattern = window.__NEXT_DATA__?.page;
	if (!routePattern || extractRouteParamNames(routePattern).length === 0) return null;
	try {
		const target = new URL(resolved, "http://vinext.local");
		const currentOrigin = getWindowOrigin();
		if (currentOrigin && target.origin !== "http://vinext.local" && target.origin !== currentOrigin) return null;
		const visiblePath = stripBasePath(window.location.pathname, __basePath);
		const visibleLocale = getLocalePathPrefix(visiblePath, window.__VINEXT_LOCALES__);
		if (extractRouteParamsFromPath(routePattern, visibleLocale ? visiblePath.slice(visibleLocale.length + 1) || "/" : visiblePath) === null) return null;
		const href = routePattern + target.search + target.hash;
		if (displayHref !== void 0) return {
			href,
			as: interpolateDynamicRouteHref(href, displayHref)?.href || null
		};
		const dynamicRoute = resolveDynamicRouteHref(href);
		if (!dynamicRoute) {
			const error = getHrefInterpolationError(href, routePattern, parseQueryString(target.search));
			if (error) throw error;
			return null;
		}
		const targetLocale = getLocalePathPrefix(target.pathname, window.__VINEXT_LOCALES__);
		return {
			href,
			as: targetLocale ? `/${targetLocale}${dynamicRoute.as}` : dynamicRoute.as
		};
	} catch (error) {
		if (error instanceof HrefInterpolationError) throw error;
		return null;
	}
}
function getCurrentUrlLocale() {
	return getCurrentBrowserLocale({
		basePath: __basePath,
		domainLocales: getDomainLocales(),
		hostname: getCurrentHostname()
	});
}
function getLocalPathname(url) {
	if (typeof window === "undefined") return null;
	if (isAbsoluteOrProtocolRelativeUrl(url)) {
		const localPath = toSameOriginAppPath(url, __basePath);
		if (localPath == null) return null;
		return stripBasePath(new URL(localPath, window.location.href).pathname, __basePath);
	}
	try {
		return stripBasePath(new URL(url, window.location.href).pathname, __basePath);
	} catch {
		return null;
	}
}
function resolvePagesErrorHtmlFetchUrl(url, locale) {
	const href = resolveUrl(url);
	const errorRoutePathname = getLocalPathname(href);
	if (errorRoutePathname !== "/404" && errorRoutePathname !== "/_error") return null;
	const resolvedUrl = applyNavigationLocale(errorRoutePathname === "/_error" ? replaceUrlPathname(href, "/404") : href, locale);
	let parsed;
	try {
		parsed = new URL(resolvedUrl, window.location.href);
	} catch {
		return null;
	}
	const fetchTarget = `${stripBasePath(parsed.pathname, __basePath)}${parsed.search}${parsed.hash}`;
	return normalizePathTrailingSlash(toBrowserNavigationHref(fetchTarget, window.location.href, __basePath), __trailingSlash);
}
function replaceUrlPathname(url, pathname) {
	try {
		const parsed = new URL(url, window.location.href);
		return `${pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return pathname;
	}
}
function resolveTransitionLocale(locale) {
	if (typeof window === "undefined") return void 0;
	if (locale === false) return window.__VINEXT_DEFAULT_LOCALE__;
	return locale ?? getCurrentUrlLocale();
}
function getDomainLocales() {
	return window.__NEXT_DATA__?.domainLocales;
}
function getCurrentHostname() {
	return window.location?.hostname;
}
function getDomainLocalePath(url, locale) {
	return getDomainLocaleUrl(url, locale, {
		basePath: __basePath,
		currentHostname: getCurrentHostname(),
		domainItems: getDomainLocales()
	});
}
/**
* Apply locale prefix to a URL for client-side navigation.
* Same logic as Link's applyLocaleToHref but reads from window globals.
*/
function applyNavigationLocale(url, locale, replaceExistingLocale = false) {
	if (!locale || typeof window === "undefined") return url;
	if (isAbsoluteOrProtocolRelativeUrl(url)) {
		const localPath = window.location ? toSameOriginAppPath(url, __basePath) : null;
		if (localPath == null) return url;
		url = localPath;
	}
	if (!replaceExistingLocale && getLocalePathPrefix(url, window.__VINEXT_LOCALES__)) return url;
	const normalizedUrl = replaceExistingLocale ? removeNavigationLocalePrefix(url) : url;
	const domainLocalePath = getDomainLocalePath(normalizedUrl, locale);
	if (domainLocalePath) return domainLocalePath;
	return addLocalePrefix(normalizedUrl, locale, window.__VINEXT_DEFAULT_LOCALE__ ?? "");
}
function removeNavigationLocalePrefix(url) {
	const locales = window.__VINEXT_LOCALES__;
	if (!locales?.length) return url;
	try {
		const parsed = new URL(url, "http://vinext.local");
		const locale = getLocalePathPrefix(parsed.pathname, locales);
		if (!locale) return url;
		return `${parsed.pathname.slice(locale.length + 1) || "/"}${parsed.search}${parsed.hash}`;
	} catch {
		return url;
	}
}
function isDefaultLocaleRootNavigation(url, locale) {
	if (typeof window === "undefined") return false;
	if (!locale || locale !== window.__VINEXT_DEFAULT_LOCALE__) return false;
	let parsed;
	try {
		parsed = new URL(url, window.location.href);
	} catch {
		return false;
	}
	return stripBasePath(parsed.pathname, __basePath) === "/";
}
function getPagesHtmlFetchUrl(browserUrl, locale) {
	if (!isDefaultLocaleRootNavigation(browserUrl, locale)) return browserUrl;
	const parsed = new URL(browserUrl, window.location.href);
	const localeRoot = normalizePathTrailingSlash(`/${locale}`, __trailingSlash);
	return normalizePathTrailingSlash(toBrowserNavigationHref(`${localeRoot}${parsed.search}${parsed.hash}`, window.location.href, __basePath), __trailingSlash);
}
/** Resolve a hash URL to the browser-visible URL used by Next.js router events. */
function resolveHashUrl(url) {
	if (typeof window === "undefined") return url;
	if (url.startsWith("#")) return window.location.pathname + window.location.search + url;
	try {
		const parsed = new URL(url, window.location.href);
		return parsed.pathname + parsed.search + parsed.hash;
	} catch {
		return url;
	}
}
/** Check if a href is only a hash change relative to the current URL */
function isHashOnlyChange(href) {
	if (href.startsWith("#")) return true;
	if (typeof window === "undefined") return false;
	return isHashOnlyBrowserUrlChange(href, window.location.href, __basePath);
}
function toHistoryAppPath(url) {
	const localUrl = isAbsoluteUrl(url) ? toSameOriginPath(url) ?? url : url;
	if (!localUrl.startsWith("/") || localUrl.startsWith("//")) return url;
	if (!__basePath) return localUrl;
	const suffixIndex = localUrl.search(/[?#]/);
	const pathname = suffixIndex === -1 ? localUrl : localUrl.slice(0, suffixIndex);
	if (!hasBasePath(pathname, __basePath)) return localUrl;
	return stripBasePath(pathname, __basePath) + (suffixIndex === -1 ? "" : localUrl.slice(suffixIndex));
}
/**
* Build router-shaped state for the initial document entry. Captures the
* active locale (from `window.__VINEXT_LOCALE__`) so a back-navigation
* popstate to this entry can recover its locale instead of falling back to
* the live window global — the locale may have changed by the time the user
* navigates back.
*/
function buildInitialRouterState() {
	const browserPath = window.location.pathname + window.location.search;
	const nextData = window.__NEXT_DATA__;
	const middlewareMatches = nextData?.__vinext?.hasMiddleware && matchesPagesMiddlewarePath(stripBasePath(window.location.pathname, __basePath));
	const routeUrl = normalizePathTrailingSlash(nextData?.page && !middlewareMatches ? withBasePath(formatUrlObject({
		pathname: nextData.page,
		query: mergeRouteParamsIntoQuery(parseQueryString(browserPath), nextData.query ?? {})
	}), __basePath) : browserPath, __trailingSlash);
	const options = {};
	if (window.__VINEXT_LOCALE__ !== void 0) options.locale = window.__VINEXT_LOCALE__;
	return {
		url: routeUrl,
		as: browserPath,
		options,
		__N: true,
		key: createHistoryKey()
	};
}
/**
* Stamp the initial document entry with router-shaped state (only if no
* state is present). An early next/router import may precede the generated
* entry's __NEXT_DATA__ and matcher setup, so the ready transition retries it.
*/
function stampInitialHistoryState() {
	installManualScrollRestoration();
	if (!window.history) return;
	const existingState = window.history.state;
	if (existingState !== null && existingState !== void 0) {
		routerRuntimeState.currentHistoryKey = getRouterStateKey(existingState) ?? routerRuntimeState.currentHistoryKey;
		return;
	}
	const nextData = window.__NEXT_DATA__;
	if (!nextData || nextData.__vinext?.hasMiddleware && !Object.hasOwn(window, "__VINEXT_MIDDLEWARE_MATCHER__")) return;
	const initialState = buildInitialRouterState();
	routerRuntimeState.currentHistoryKey = initialState.key;
	window.history.replaceState(initialState, "");
}
setStampInitialHistoryState(stampInitialHistoryState);
/** Save current scroll position into history state for back/forward restoration.
*
* Merging into the existing state preserves any router-owned fields (`__N`,
* `url`, `as`, `options`, `key`). If the install-time stamp didn't run
* (Router.push called before installPagesRouterRuntime), fall back to
* minting the same shape here so the entry isn't treated as foreign.
*/
function saveScrollPosition() {
	const position = getWindowScrollPosition();
	const existing = isUnknownRecord(window.history.state) ? window.history.state : null;
	const scroll = {
		__vinext_scrollX: position.x,
		__vinext_scrollY: position.y
	};
	const base = existing ?? buildInitialRouterState();
	const key = getRouterStateKey(base);
	if (key !== void 0) {
		routerRuntimeState.currentHistoryKey = key;
		saveScrollPositionToSessionStorage(key, position);
	}
	window.history.replaceState({
		...base,
		...scroll
	}, "");
}
function getWindowScrollPosition() {
	return {
		x: window.scrollX,
		y: window.scrollY
	};
}
function getScrollStorageKey(historyKey) {
	return `__next_scroll_${historyKey}`;
}
function readScrollPosition(value) {
	if (!isUnknownRecord(value)) return null;
	const nextX = value.x;
	const nextY = value.y;
	if (typeof nextX === "number" && typeof nextY === "number") return {
		x: nextX,
		y: nextY
	};
	const vinextX = value.__vinext_scrollX;
	const vinextY = value.__vinext_scrollY;
	if (typeof vinextX === "number" && typeof vinextY === "number") return {
		x: vinextX,
		y: vinextY
	};
	return null;
}
function saveScrollPositionToSessionStorage(key, position) {
	if (!manualScrollRestoration) return;
	try {
		window.sessionStorage.setItem(getScrollStorageKey(key), JSON.stringify(position));
	} catch {}
}
function readScrollPositionFromSessionStorage(key) {
	if (!manualScrollRestoration) return null;
	try {
		const value = window.sessionStorage.getItem(getScrollStorageKey(key));
		if (value === null) return null;
		return readScrollPosition(JSON.parse(value));
	} catch {
		return null;
	}
}
let _ssrContext = null;
let _getSSRContext = () => _ssrContext;
let _setSSRContextImpl = (ctx) => {
	_ssrContext = ctx;
};
/**
* Register ALS-backed state accessors. Called by router-state.ts on import.
* @internal
*/
function _registerRouterStateAccessors(accessors) {
	_getSSRContext = accessors.getSSRContext;
	_setSSRContextImpl = accessors.setSSRContext;
}
function setSSRContext(ctx) {
	_setSSRContextImpl(ctx);
}
const PAGES_NAVIGATION_NOTIFY_KEY = Symbol.for("vinext.navigation.pagesNavigationNotify");
let _cachedClientPagesNavCtx = null;
let _cachedClientPagesNavCtxKey = null;
function _buildClientPagesNavigationContext(routePattern, resolvedPath, searchString, isReady, nextData) {
	const cacheKey = `${isReady ? "1" : "0"}|${routePattern}|${resolvedPath}|${searchString}`;
	if (_cachedClientPagesNavCtxKey === cacheKey && _cachedClientPagesNavCtx) return _cachedClientPagesNavCtx;
	const searchParams = isReady ? new URLSearchParams(searchString) : new URLSearchParams();
	const params = isReady ? extractRouteParamsFromPath(routePattern, resolvedPath) ?? getRouteParamsFromQuery(routePattern, nextData?.query ?? {}) ?? {} : null;
	const isAutoExportDynamic = nextData?.autoExport === true && extractRouteParamNames(routePattern).length > 0;
	const ctx = {
		pathname: resolvePagesNavigationPathname(resolvedPath, nextData?.isFallback === true, isAutoExportDynamic, isReady),
		searchParams,
		params
	};
	_cachedClientPagesNavCtx = ctx;
	_cachedClientPagesNavCtxKey = cacheKey;
	return ctx;
}
const _ssrPagesNavCtxCache = /* @__PURE__ */ new WeakMap();
/**
* Cross-router compat shim source for `next/navigation` hooks.
*
* Returns the current Pages Router state shaped as a navigation context so
* the App Router hooks (useParams/useSearchParams/usePathname) can act as
* compat shims when invoked inside a Pages Router render. Mirrors Next.js's
* `adaptForPathParams` and `adaptForSearchParams` in
* .nextjs-ref/packages/next/src/shared/lib/router/adapters.tsx, which Next.js
* uses to populate SearchParamsContext / PathParamsContext for the Pages
* Router (see packages/next/src/server/render.tsx and
* packages/next/src/client/index.tsx).
*
* Returns `null` when there is no Pages Router state available — e.g. App
* Router pages, RSC-only renders, or pre-router renders. Callers should
* treat null as "App Router context, use normal app-router state".
*/
function getPagesNavigationContext() {
	if (typeof window === "undefined") {
		const ssrCtx = _getSSRContext();
		if (!ssrCtx) return null;
		const cached = _ssrPagesNavCtxCache.get(ssrCtx);
		if (cached) return cached;
		let searchString = "";
		let resolvedPath;
		try {
			const url = new URL(ssrCtx.asPath, "http://_");
			searchString = url.search;
			resolvedPath = url.pathname;
		} catch {
			resolvedPath = ssrCtx.pathname;
		}
		const isReady = ssrCtx.navigationIsReady ?? true;
		const searchParams = isReady ? new URLSearchParams(searchString) : new URLSearchParams();
		const params = isReady ? extractRouteParamsFromPath(ssrCtx.pathname, resolvedPath) ?? getRouteParamsFromQuery(ssrCtx.pathname, ssrCtx.query) ?? {} : null;
		const isAutoExportDynamic = ssrCtx.nextData?.autoExport === true && extractRouteParamNames(ssrCtx.pathname).length > 0;
		const ctx = {
			pathname: resolvePagesNavigationPathname(resolvedPath, ssrCtx.isFallback === true, isAutoExportDynamic, isReady),
			searchParams,
			params
		};
		_ssrPagesNavCtxCache.set(ssrCtx, ctx);
		return ctx;
	}
	if (!isPagesRouterDocumentActive()) return null;
	const resolvedPath = removeNavigationLocalePrefix(stripBasePath(window.location.pathname, __basePath));
	const nextData = window.__NEXT_DATA__;
	const pattern = resolvePagesRoutePatternForPath(nextData?.page, resolvedPath);
	if (!pattern) return null;
	return _buildClientPagesNavigationContext(pattern, resolvedPath, window.location.search, isPagesRouterReady(), nextData);
}
/**
* Extract param names from a Next.js route pattern.
* E.g., "/posts/[id]" → ["id"], "/docs/[...slug]" → ["slug"],
* "/shop/[[...path]]" → ["path"], "/blog/[year]/[month]" → ["year", "month"]
* Also handles internal format: "/posts/:id" → ["id"], "/docs/:slug+" → ["slug"]
*/
function extractRouteParamNames(pattern) {
	const names = [];
	const bracketMatches = pattern.matchAll(/\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}/g);
	for (const m of bracketMatches) names.push(m[1]);
	if (names.length > 0) return names;
	const colonMatches = pattern.matchAll(/:([^/+*]+)[+*]?/g);
	for (const m of colonMatches) names.push(m[1]);
	return names;
}
/**
* Resolve the `pathname` snapshot for the Pages Router navigation context.
* Shared by the client and SSR branches of `getPagesNavigationContext` so both
* runtimes derive identical null-ness — diverging here would reintroduce a
* hydration mismatch. Returns `null` for a `getStaticPaths` fallback shell or a
* pre-ready auto-export dynamic route (the live path is published once the
* client router becomes ready).
*/
function resolvePagesNavigationPathname(resolvedPath, isFallback, isAutoExportDynamic, isReady) {
	return isFallback || isAutoExportDynamic && !isReady ? null : resolvedPath;
}
let _cachedPagesRoutePatternKey = null;
let _cachedPagesRoutePattern;
function resolvePagesRoutePatternForPath(nextDataPage, resolvedPath) {
	if (nextDataPage && extractRouteParamNames(nextDataPage).length > 0) return nextDataPage;
	const cacheKey = `${nextDataPage ?? ""}|${resolvedPath}`;
	if (_cachedPagesRoutePatternKey === cacheKey) return _cachedPagesRoutePattern;
	let resolved = nextDataPage;
	for (const pattern of window.__VINEXT_PAGE_PATTERNS__ ?? []) if (matchRoutePattern(splitPathSegments(resolvedPath), routePatternParts(pattern))) {
		resolved = pattern;
		break;
	}
	_cachedPagesRoutePatternKey = cacheKey;
	_cachedPagesRoutePattern = resolved;
	return resolved;
}
function getSerializedRouteQuery(nextData) {
	const query = {};
	for (const [key, value] of Object.entries(nextData?.query ?? {})) if (typeof value === "string") query[key] = value;
	else if (Array.isArray(value)) query[key] = [...value];
	return query;
}
function extractRouteParamsFromPath(pattern, pathname) {
	return matchRoutePattern(splitPathSegments(pathname), routePatternParts(pattern));
}
function getRouteParamsFromQuery(pattern, query) {
	const names = extractRouteParamNames(pattern);
	if (names.length === 0) return null;
	const params = {};
	let hasParam = false;
	for (const name of names) {
		const value = query[name];
		if (typeof value === "string") {
			params[name] = value;
			hasParam = true;
		} else if (Array.isArray(value)) {
			params[name] = [...value];
			hasParam = true;
		}
	}
	return hasParam ? params : null;
}
function getRouteQueryFromNextData(nextData, resolvedPath) {
	const routeQuery = {};
	if (!nextData?.query || !nextData.page) return routeQuery;
	if (extractRouteParamsFromPath(nextData.page, resolvedPath) === null) {
		for (const [key, value] of Object.entries(nextData.query)) if (typeof value === "string") routeQuery[key] = value;
		else if (Array.isArray(value)) routeQuery[key] = [...value];
		return routeQuery;
	}
	const routeParamNames = extractRouteParamNames(nextData.page);
	if (routeParamNames.length === 0) return routeQuery;
	const currentRouteParams = extractRouteParamsFromPath(nextData.page, resolvedPath);
	if (currentRouteParams) return currentRouteParams;
	for (const key of routeParamNames) {
		const value = nextData.query[key];
		if (typeof value === "string") routeQuery[key] = value;
		else if (Array.isArray(value)) routeQuery[key] = [...value];
	}
	return routeQuery;
}
function getPathnameAndQuery() {
	if (typeof window === "undefined") {
		const _ssrCtx = _getSSRContext();
		if (_ssrCtx) {
			const query = {};
			for (const [key, value] of Object.entries(_ssrCtx.query)) query[key] = Array.isArray(value) ? [...value] : value;
			return {
				pathname: _ssrCtx.pathname,
				query,
				asPath: _ssrCtx.asPath
			};
		}
		return {
			pathname: "/",
			query: {},
			asPath: "/"
		};
	}
	const canonicalResolvedPath = removeNavigationLocalePrefix(stripBasePath(window.location.pathname, __basePath));
	const pathname = window.__NEXT_DATA__?.page ?? canonicalResolvedPath;
	const nextData = window.__NEXT_DATA__;
	if (!isPagesRouterReady() && !routerRuntimeState.routerDidNavigate && nextData) return {
		pathname,
		query: getSerializedRouteQuery(nextData),
		asPath: getCurrentHistoryAsPath() ?? canonicalResolvedPath + window.location.search + window.location.hash
	};
	const routeQuery = getRouteQueryFromNextData(nextData, canonicalResolvedPath);
	const searchQuery = {};
	const params = new URLSearchParams(window.location.search);
	for (const [key, value] of params) addQueryParam(searchQuery, key, value);
	const routePattern = nextData?.page ?? pathname;
	const isRewrite = extractRouteParamsFromPath(routePattern, canonicalResolvedPath) === null;
	const rewriteRouteParams = isRewrite ? getRouteParamsFromQuery(routePattern, routeQuery) : null;
	return {
		pathname,
		query: isRewrite ? {
			...routeQuery,
			...searchQuery,
			...rewriteRouteParams
		} : {
			...searchQuery,
			...routeQuery
		},
		asPath: getCurrentHistoryAsPath() ?? canonicalResolvedPath + window.location.search + window.location.hash
	};
}
function getCurrentHistoryAsPath() {
	const state = window.history?.state;
	if (!isNextRouterState(state) || typeof state.as !== "string") return null;
	try {
		const browserUrl = new URL(window.location.href);
		const stateLocale = state.options.locale === false ? void 0 : state.options.locale;
		const stateAs = toHistoryAppPath(state.as);
		const localizedStateAs = applyNavigationLocale(stateAs, stateLocale);
		const stateUrl = new URL(toBrowserNavigationHref(localizedStateAs, window.location.href, __basePath), window.location.href);
		if (stateUrl.pathname !== browserUrl.pathname || stateUrl.search !== browserUrl.search) return null;
		const appAs = removeNavigationLocalePrefix(stripHash(stateAs));
		const visibleAs = `${removeNavigationLocalePrefix(stripBasePath(window.location.pathname, __basePath))}${window.location.search}`;
		return `${appAs || visibleAs}${window.location.hash}`;
	} catch {
		return null;
	}
}
function getPagesNavigationIsReadyFromSerializedState(routePattern, searchString, nextData) {
	if (!routePattern) return true;
	if (nextData?.gssp === true || nextData?.gip === true || nextData?.isExperimentalCompile === true || nextData?.appGip === true && nextData.gsp !== true) return true;
	const autoExportDynamic = nextData?.autoExport === true && extractRouteParamNames(routePattern).length > 0;
	const hasSearch = searchString.length > 0;
	const hasRewrites = nextData?.__vinext?.hasRewrites === true;
	return !autoExportDynamic && !hasSearch && !hasRewrites;
}
function shouldDeferInitialPagesRouterReady() {
	if (typeof window === "undefined") return false;
	const nextData = window.__NEXT_DATA__;
	if (!nextData) return false;
	return !getPagesNavigationIsReadyFromSerializedState(nextData.page, window.location.search, nextData);
}
function isPagesRouterReady() {
	return routerRuntimeState.pagesRouterReady;
}
function isPagesRouterDocumentActive() {
	if (typeof window === "undefined") return true;
	if (window.__VINEXT_PAGE_LOADERS__) return true;
	if (window.next?.appDir === true) return false;
	if (window.next?.router) return true;
	return Boolean(window.__VINEXT_APP__ || window.__VINEXT_APP_LOADER__);
}
function markPagesRouterReady() {
	if (typeof window === "undefined" || routerRuntimeState.pagesRouterReady) return false;
	routerRuntimeState.pagesRouterReady = true;
	return true;
}
function initializePagesRouterReadyFromNextData(nextData, forceReady = false) {
	if (typeof window === "undefined") return;
	stampInitialHistoryState();
	routerRuntimeState.pagesRouterReady = forceReady || getPagesNavigationIsReadyFromSerializedState(nextData.page, window.location.search, nextData);
}
function markPagesRouterHydrated() {
	if (typeof window === "undefined" || window.__NEXT_HYDRATED === true) return;
	const hydratedAt = performance.now();
	window.__VINEXT_HYDRATED_AT = hydratedAt;
	window.__NEXT_HYDRATED = true;
	window.__NEXT_HYDRATED_AT = hydratedAt;
	window.__NEXT_HYDRATED_CB?.();
}
function PagesRouterHydrationMarker() {
	useEffect(() => {
		markPagesRouterHydrated();
	}, []);
	return null;
}
function getRouterSnapshot() {
	const isReady = typeof window === "undefined" ? _getSSRContext()?.navigationIsReady ?? true : isPagesRouterReady();
	return {
		...getPathnameAndQuery(),
		isReady
	};
}
function notifyNextNavigationPagesContext() {
	const notify = globalThis[PAGES_NAVIGATION_NOTIFY_KEY];
	notify?.();
}
/**
* Error thrown when a navigation is superseded by a newer one.
* Matches Next.js's convention of an Error with `.cancelled = true`.
*/
var NavigationCancelledError = class extends Error {
	cancelled = true;
	constructor(_route) {
		super("Route Cancelled");
	}
};
var InternalNavigationRedirect = class extends Error {
	destination;
	constructor(destination) {
		super("Internal navigation redirect");
		this.destination = destination;
	}
};
function cancelActiveNavigationEvent(routeProps) {
	const active = routerRuntimeState.activeNavigationEvent;
	if (active === null || active.cancellationEmitted) return;
	routerRuntimeState.navigationId += 1;
	routerRuntimeState.activeAbortController?.abort();
	routerRuntimeState.activeAbortController = null;
	cancelPreviousRenderCommit();
	active.cancellationEmitted = true;
	routerEvents.emit("routeChangeError", new NavigationCancelledError(active.url), active.url, routeProps);
	if (routerRuntimeState.activeNavigationEvent === active) routerRuntimeState.activeNavigationEvent = null;
}
function clearActiveNavigationEvent(context) {
	if (routerRuntimeState.activeNavigationEvent === context) routerRuntimeState.activeNavigationEvent = null;
}
/**
* Error thrown after queueing a hard navigation fallback for a known failure
* mode. Callers can use this to avoid scheduling the same hard navigation twice.
*/
var HardNavigationScheduledError = class extends Error {
	hardNavigationScheduled = true;
	constructor(message) {
		super(message);
		this.name = "HardNavigationScheduledError";
	}
};
function cancelPreviousRenderCommit() {
	routerRuntimeState.cancelPendingRenderCommit?.();
	routerRuntimeState.cancelPendingRenderCommit = null;
}
function scheduleHardNavigationAndThrow(url, message) {
	assertSafeNavigationUrl(url, HardNavigationScheduledError);
	if (typeof window === "undefined") throw new HardNavigationScheduledError(message);
	window.location.href = url;
	throw new HardNavigationScheduledError(message);
}
function isPageComponent(value) {
	if (typeof value === "function") return true;
	if (!isUnknownRecord(value)) return false;
	return value.$$typeof === Symbol.for("react.forward_ref") || value.$$typeof === Symbol.for("react.memo");
}
function isAppComponent(value) {
	return isPageComponent(value);
}
function resolveSameOriginRedirectedUrl(responseUrl) {
	const appPath = toSameOriginAppPath(responseUrl, __basePath);
	if (appPath === null) return null;
	return normalizePathTrailingSlash(appPath, __trailingSlash);
}
function stripLocalePrefixForApiRedirect(appPath) {
	const locales = window.__VINEXT_LOCALES__;
	if (!locales || locales.length === 0) return appPath;
	try {
		const parsed = new URL(appPath, "http://vinext.local");
		const pathname = stripBasePath(parsed.pathname, __basePath);
		const firstSegment = pathname.split("/")[1];
		if (!firstSegment || !locales.includes(firstSegment)) return appPath;
		const withoutLocale = pathname.slice(firstSegment.length + 1) || "/";
		if (withoutLocale !== "/api" && !withoutLocale.startsWith("/api/")) return appPath;
		return `${withoutLocale}${parsed.search}${parsed.hash}`;
	} catch {
		return appPath;
	}
}
function resolveLocalRedirectUrl(location) {
	let appPath;
	if (location.startsWith("/") && !location.startsWith("//")) try {
		const parsed = new URL(location, "http://vinext.local");
		const pathname = stripBasePath(parsed.pathname, __basePath);
		appPath = pathname.startsWith("//") ? toSameOriginAppPath(new URL(location, window.location.href).href, __basePath) : pathname + parsed.search + parsed.hash;
	} catch {
		appPath = location;
	}
	else appPath = toSameOriginAppPath(location, __basePath);
	if (appPath === null) return null;
	return normalizePathTrailingSlash(stripLocalePrefixForApiRedirect(appPath), __trailingSlash);
}
function hasClientRewriteRules() {
	const rewrites = window.__VINEXT_CLIENT_REWRITES__;
	return Boolean(rewrites && (rewrites.beforeFiles.length > 0 || rewrites.afterFiles.length > 0 || rewrites.fallback.length > 0));
}
function hasClientAppRouteManifest() {
	const routes = window.__VINEXT_LINK_PREFETCH_ROUTES__;
	const routeHandlers = window.__VINEXT_APP_ROUTE_HANDLERS__;
	return Array.isArray(routes) && routes.length > 0 || Array.isArray(routeHandlers) && routeHandlers.length > 0;
}
function getClientConfigRouteContext(href) {
	let parsed;
	try {
		parsed = new URL(href, window.location.href);
	} catch {
		return null;
	}
	if (parsed.origin !== getWindowOrigin()) return null;
	const hadBasePath = __basePath ? hasBasePath(parsed.pathname, __basePath) : true;
	const pathname = hadBasePath ? stripBasePath(parsed.pathname, __basePath) : parsed.pathname;
	const headers = new Headers({ "user-agent": globalThis.navigator?.userAgent ?? "" });
	return {
		basePathState: {
			basePath: __basePath,
			hadBasePath
		},
		context: {
			cookies: parseCookieHeader(globalThis.document?.cookie ?? ""),
			headers,
			host: parsed.hostname,
			query: parsed.searchParams
		},
		pathname,
		search: parsed.search
	};
}
/**
* matchRedirect has already applied basePath to a config destination, so a
* local one that resolves outside it (`/../outside`, or a `basePath: false`
* rule) is another app's URL. resolveLocalRedirectUrl would treat it as an app
* path and re-add basePath, so it is followed as a document navigation instead,
* landing where the server's redirect does.
*/
function configRedirectLeavesBasePath(location) {
	if (!__basePath || !location.startsWith("/") || location.startsWith("//")) return false;
	return !hasBasePath(new URL(location, "http://vinext.local").pathname, __basePath);
}
async function resolveClientConfigRedirect(routeContext) {
	const redirects = window.__VINEXT_CLIENT_REDIRECTS__;
	if (!redirects || redirects.length === 0) return null;
	const [{ matchClientRedirect }, { encodeRedirectLocation, preserveRedirectDestinationQuery }] = await Promise.all([import("../client/client-redirect-matcher.js"), import("../config/config-matchers.js")]);
	const redirect = matchClientRedirect(routeContext.pathname, redirects, routeContext.context, routeContext.basePathState);
	if (!redirect) return null;
	return encodeRedirectLocation(preserveRedirectDestinationQuery(redirect.destination, routeContext.search, redirect.destinationQuery));
}
function applyClientConfigRewrite(href, rewrite, matchClientRewrite) {
	const routeContext = getClientConfigRouteContext(href);
	if (!routeContext) return null;
	const result = matchClientRewrite(routeContext.pathname, rewrite, routeContext.context, routeContext.basePathState);
	if (result === null) return null;
	if (result.kind === "server") return { kind: "document" };
	return {
		href: mergeRewriteQuery(href, result.destination),
		kind: "rewrite"
	};
}
function shouldEvaluateClientConfigRule(ruleBasePath, state) {
	if (!state.basePath) return true;
	return ruleBasePath === false ? !state.hadBasePath : state.hadBasePath;
}
function isSerializedRewriteDestination(destination) {
	if (!destination.startsWith("/") || destination.startsWith("//")) return true;
	try {
		const parsed = new URL(destination, "http://n");
		return parsed.pathname + parsed.search + parsed.hash === destination;
	} catch {
		return false;
	}
}
function isExternalClientConfigUrl(url) {
	return /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//");
}
/**
* The route context of `href` when some config redirect source matches it, so
* resolveClientConfigRedirect can reuse it instead of parsing the URL and
* cookies again. Null when no redirect can match.
*/
function getClientConfigRedirectRouteContext(href) {
	const redirects = window.__VINEXT_CLIENT_REDIRECTS__;
	if (!redirects || redirects.length === 0) return null;
	const routeContext = getClientConfigRouteContext(href);
	if (!routeContext) return null;
	for (const redirect of redirects) {
		if (!shouldEvaluateClientConfigRule(redirect.basePath, routeContext.basePathState)) continue;
		if (execConfigSource(routeContext.pathname, redirect.source) !== null) return routeContext;
	}
	return null;
}
function resolveClientConfigRewriteSync(href) {
	const rewrites = window.__VINEXT_CLIENT_REWRITES__;
	if (!rewrites) return null;
	let currentHref = href;
	let matched = false;
	for (const rewrite of rewrites.beforeFiles) {
		const routeContext = getClientConfigRouteContext(currentHref);
		if (!routeContext) return null;
		if (!shouldEvaluateClientConfigRule(rewrite.basePath, routeContext.basePathState)) continue;
		const match = execConfigSource(routeContext.pathname, rewrite.source);
		if (match === null) continue;
		if (rewrite.has || rewrite.requiresServerEvaluation) return void 0;
		if (match.unmatched.length > 0) return void 0;
		const { params } = match;
		if (!isSerializedRewriteDestination(rewrite.destination)) return void 0;
		if (clientRewriteAppendsParams(rewrite.destination, params)) return void 0;
		const rewritten = substituteDestinationParams(rewrite.destination, params, "rewrite");
		if (!/^(?:https?:\/\/|\/(?![\\/\t\n\r]))/.test(rewritten)) return void 0;
		if (isExternalClientConfigUrl(rewritten)) return { kind: "document" };
		currentHref = mergeRewriteQuery(currentHref, rewritten);
		matched = true;
	}
	return matched ? {
		href: currentHref,
		kind: "rewrite"
	} : null;
}
/**
* Query-only navigations to the already-mounted destination of a beforeFiles
* rewrite can reuse the current route info. Next.js keeps that route info in
* `Router.components`, so its `beforeHistoryChange`/history commit happens in
* the click turn instead of waiting for another page-module load. Vinext does
* not keep the same route-info cache, but the generated loader manifest lets
* us prove the rewritten target is the page that is already mounted.
*/
function reusesMountedConfigRewritePage(href) {
	let current;
	let target;
	try {
		current = new URL(window.location.href);
		target = new URL(href, current);
	} catch {
		return false;
	}
	if (target.origin !== current.origin || target.pathname !== current.pathname) return false;
	if (target.search === current.search) return false;
	if (getClientConfigRedirectRouteContext(href)) return false;
	const rewrite = resolveClientConfigRewriteSync(href);
	if (rewrite?.kind !== "rewrite") return false;
	const dataTarget = resolvePagesDataNavigationTarget(rewrite.href, __basePath);
	const nextData = window.__NEXT_DATA__;
	if (dataTarget?.dataKind !== "none" || dataTarget.pattern !== nextData?.page || nextData.gip === true || nextData.appGip === true) return false;
	return getMiddlewarePagesDataFetchUrl(href, dataTarget) === null;
}
async function resolveClientConfigRewrite(href) {
	const rewrites = window.__VINEXT_CLIENT_REWRITES__;
	if (!rewrites || rewrites.beforeFiles.length === 0) return null;
	const { matchClientRewrite } = await import("../client/client-rewrite-matcher.js");
	let currentHref = href;
	let matched = false;
	for (const rewrite of rewrites.beforeFiles) {
		const result = applyClientConfigRewrite(currentHref, rewrite, matchClientRewrite);
		if (result?.kind === "document") return result;
		if (result?.kind !== "rewrite") continue;
		currentHref = result.href;
		matched = true;
	}
	return matched ? {
		href: currentHref,
		kind: "rewrite"
	} : null;
}
function getMiddlewarePagesDataFetchUrl(browserUrl, dataTarget, routeUrl = browserUrl) {
	const middlewareDataHref = getPagesMiddlewareDataHref(browserUrl, __basePath, dataTarget?.prefetchLocale ? { locale: dataTarget.prefetchLocale } : void 0, routeUrl);
	if (!middlewareDataHref) return null;
	if (dataTarget?.dataKind === "static" && dataTarget.middlewareDataHref === middlewareDataHref && dataTarget.prefetchDataHref) return dataTarget.prefetchDataHref;
	return middlewareDataHref;
}
function getPagesDataCacheHref(dataHref) {
	try {
		return new URL(dataHref, window.location.href).href;
	} catch {
		return dataHref;
	}
}
function shouldEvictMiddlewareDataCache(middlewareEffect, dataTarget) {
	return middlewareEffect?.redirectLocation != null || dataTarget?.dataKind !== "static";
}
async function resolveMiddlewareDataEffect(browserUrl, signal, dataTarget, routeUrl = browserUrl) {
	const dataUrl = getMiddlewarePagesDataFetchUrl(browserUrl, dataTarget, routeUrl);
	if (!dataUrl) return null;
	if (signal.aborted) throw new DOMException("Aborted", "AbortError");
	try {
		const res = await fetchCachedPagesData(dataUrl, {
			headers: {
				Accept: "application/json",
				"x-nextjs-data": "1"
			},
			signal
		});
		return {
			dataHref: getPagesDataCacheHref(dataUrl),
			redirectLocation: res.headers.get("x-nextjs-redirect"),
			rewriteTarget: res.headers.get("x-nextjs-rewrite"),
			response: res
		};
	} catch {
		return null;
	}
}
/**
* React to a gSSP/gSP `__N_REDIRECT` marker returned on a client data
* navigation.
*
* Internal destinations (absolute paths, unless the redirect opted out of
* basePath via `__N_REDIRECT_BASE_PATH === false`) are followed with a fresh
* client-side navigation that preserves the originating push/replace mode. The
* caller unwinds the source navigation and re-dispatches the destination,
* so only the destination commits history state. External (or non-absolute)
* destinations fall back to a hard navigation.
*
* Ported from Next.js: packages/next/src/shared/lib/router/router.ts
* (`pageProps.__N_REDIRECT` handling — internal `this.change` vs
* `handleHardNavigation`).
*/
function handleDataRedirect(destination, redirectBasePath) {
	if (!(destination.startsWith("/") && redirectBasePath !== false)) scheduleHardNavigationAndThrow(destination, "Navigation redirected externally");
	throw new InternalNavigationRedirect(destination);
}
async function loadTargetPageModule(target, url, failurePrefix) {
	try {
		return await target.loader();
	} catch (err) {
		console.error("[vinext] Page loader threw during navigation:", err);
		scheduleHardNavigationAndThrow(url, `${failurePrefix}: page loader threw`);
	}
}
async function loadPagesAppComponent() {
	let AppComponent = window.__VINEXT_APP__;
	if (!AppComponent && typeof window.__VINEXT_APP_LOADER__ === "function") try {
		const appModule = await window.__VINEXT_APP_LOADER__();
		AppComponent = isAppComponent(appModule.default) ? appModule.default : void 0;
		if (AppComponent) window.__VINEXT_APP__ = AppComponent;
	} catch {}
	return AppComponent;
}
function buildPagesNavigationNextData(target, props) {
	const mergedQuery = mergeRouteParamsIntoQuery(parseQueryString(target.search), target.params);
	const prev = window.__NEXT_DATA__;
	const nextLocale = (window.__VINEXT_LOCALES__?.length ?? 0) > 0 ? target.locale ?? window.__VINEXT_DEFAULT_LOCALE__ : prev?.locale;
	return {
		...prev,
		props,
		page: target.pattern,
		query: mergedQuery,
		buildId: target.buildId,
		isFallback: false,
		isPreview: props.__N_PREVIEW === true,
		...nextLocale !== void 0 ? { locale: nextLocale } : {}
	};
}
function propsObject(value) {
	return isUnknownRecord(value) ? value : {};
}
async function loadComponentOnlyProps(PageComponent, AppComponent, target, asPath) {
	const query = mergeRouteParamsIntoQuery(parseQueryString(target.search), target.params);
	const ctx = {
		pathname: target.pattern,
		query,
		asPath,
		locale: target.locale ?? window.__VINEXT_LOCALE__,
		locales: window.__VINEXT_LOCALES__,
		defaultLocale: window.__VINEXT_DEFAULT_LOCALE__
	};
	if (typeof AppComponent?.getInitialProps === "function") {
		const AppTree = (appProps) => createElement(AppComponent, {
			...appProps,
			Component: PageComponent,
			router: singletonRouter
		});
		return propsObject(await AppComponent.getInitialProps({
			Component: PageComponent,
			AppTree,
			ctx,
			router: singletonRouter
		}));
	}
	if (typeof PageComponent.getInitialProps === "function") return { pageProps: propsObject(await PageComponent.getInitialProps(ctx)) };
	return { pageProps: {} };
}
async function renderPagesNavigationTarget(url, target, props, options, assertStillCurrent, preloaded) {
	const pageModule = preloaded?.pageModule ?? await loadTargetPageModule(target, url, "Navigation failed");
	assertStillCurrent();
	const PageComponent = pageModule.default;
	if (!isPageComponent(PageComponent)) scheduleHardNavigationAndThrow(url, "Navigation failed: page module default export is not a component");
	const AppComponent = preloaded?.appComponent ?? await loadPagesAppComponent();
	assertStillCurrent();
	const React = (await import("react")).default;
	assertStillCurrent();
	const pageProps = Object.assign({}, props.pageProps);
	props.pageProps = pageProps;
	let element;
	if (AppComponent) element = React.createElement(AppComponent, {
		...props,
		Component: PageComponent,
		router: singletonRouter
	});
	else element = React.createElement(PageComponent, pageProps);
	const nextData = buildPagesNavigationNextData(target, props);
	options.beforeHistoryChange?.();
	window.__NEXT_DATA__ = nextData;
	applyVinextLocaleGlobals(window, nextData);
	await renderPagesRouterElement(element, options.scroll);
	assertStillCurrent();
}
async function navigateClientNoData(url, target, controller, assertStillCurrent, options = {}) {
	if (!window.__VINEXT_ROOT__) {
		window.location.href = url;
		return;
	}
	if (controller.signal.aborted) throw new NavigationCancelledError(url);
	const pageModule = await loadTargetPageModule(target, url, "Navigation failed");
	assertStillCurrent();
	const PageComponent = pageModule.default;
	if (!isPageComponent(PageComponent)) scheduleHardNavigationAndThrow(url, "Navigation failed: page module default export is not a component");
	const AppComponent = await loadPagesAppComponent();
	assertStillCurrent();
	const props = await loadComponentOnlyProps(PageComponent, AppComponent, target, url);
	assertStillCurrent();
	await renderPagesNavigationTarget(url, target, props, options, assertStillCurrent, {
		appComponent: AppComponent,
		pageModule
	});
}
/**
* Perform client-side navigation via the `/_next/data/<id>/<page>.json`
* endpoint. Used when `__VINEXT_PAGE_LOADERS__` has a matching code-split
* loader for the target pattern (the prod hot path). Falls back to the
* HTML extraction path (`navigateClientHtml`) when this returns `null`.
*
* Failure modes (404, 5xx, network, parse, missing loader, soft redirect)
* all queue a hard navigation and throw `HardNavigationScheduledError`,
* mirroring the existing HTML-path failure protocol. The hard reload is
* the deploy-skew safety net: when the server's buildId has rotated, the
* data endpoint returns 404 and the client lands on the new build via a
* full document load.
*/
async function navigateClientData(url, initialTarget, controller, navId, assertStillCurrent, options = {}, prefetchedResponse) {
	if (!window.__VINEXT_ROOT__) {
		window.location.href = url;
		return;
	}
	if (controller.signal.aborted) throw new NavigationCancelledError(url);
	let res = prefetchedResponse;
	if (!res) try {
		const headers = {
			Accept: "application/json",
			"x-nextjs-data": "1"
		};
		const deploymentId = getDeploymentId();
		if (deploymentId) headers[NEXT_DEPLOYMENT_ID_HEADER] = deploymentId;
		res = await (initialTarget.dataKind === "static" && singletonRouter.isPreview !== true ? fetchStaticPagesData : dedupedPagesDataFetch)(initialTarget.dataHref, {
			headers,
			signal: controller.signal
		});
	} catch (err) {
		if (err instanceof DOMException && err.name === "AbortError") throw new NavigationCancelledError(url);
		throw err;
	}
	assertStillCurrent();
	const responseDeploymentId = res.headers.get("x-nextjs-deployment-id");
	const currentDeploymentId = getDeploymentId() ?? null;
	if (responseDeploymentId !== null && responseDeploymentId !== currentDeploymentId) scheduleHardNavigationAndThrow(url, "Loaded static props were from an outdated deployment");
	const softRedirect = res.headers.get("x-nextjs-redirect");
	if (softRedirect) {
		const redirectedUrl = resolveLocalRedirectUrl(softRedirect);
		if (!redirectedUrl) scheduleHardNavigationAndThrow(softRedirect, "Navigation redirected externally");
		throw new InternalNavigationRedirect(redirectedUrl);
	}
	if (res.status === 404) {
		let isNotFound = false;
		try {
			const notFoundBody = await res.clone().json();
			isNotFound = isUnknownRecord(notFoundBody) && notFoundBody.notFound === true;
		} catch {}
		if (isNotFound) {
			if (!window.__VINEXT_PAGE_LOADERS__?.["/404"]) {
				const errorLoader = window.__VINEXT_PAGE_LOADERS__?.["/_error"];
				const errorTarget = {
					...initialTarget,
					pattern: "/_error",
					pagePath: "/_error",
					dataKind: "none",
					loader: errorLoader ?? (() => import("next/error"))
				};
				const pageModule = await loadTargetPageModule(errorTarget, url, "Data navigation failed");
				assertStillCurrent();
				const PageComponent = pageModule.default;
				if (!isPageComponent(PageComponent)) scheduleHardNavigationAndThrow(url, "Data navigation failed: error page default export is not a component");
				const appComponent = await loadPagesAppComponent();
				assertStillCurrent();
				const props = await loadComponentOnlyProps(PageComponent, appComponent, errorTarget, url);
				assertStillCurrent();
				await renderPagesNavigationTarget(url, initialTarget, props, options, assertStillCurrent, {
					appComponent,
					pageModule
				});
				return;
			}
			const notFoundFetchUrl = resolvePagesErrorHtmlFetchUrl("/404", initialTarget.locale);
			if (!notFoundFetchUrl) scheduleHardNavigationAndThrow(url, "Data navigation failed: no 404 route available");
			const requestedQuery = mergeRouteParamsIntoQuery(parseQueryString(initialTarget.search), initialTarget.params);
			await navigateClientHtml(url, notFoundFetchUrl, controller, navId, assertStillCurrent, {
				...options,
				allowNotFoundResponse: true,
				nextDataRouteState: {
					page: initialTarget.pattern,
					query: requestedQuery
				}
			});
			return;
		}
	}
	if (!res.ok) {
		if (options.isHydrationQueryUpdate) return;
		scheduleHardNavigationAndThrow(url, "Failed to load static props");
	}
	const rewriteTarget = res.headers.get("x-nextjs-rewrite");
	const target = rewriteTarget ? resolvePagesDataNavigationTarget(rewriteTarget, __basePath, { locale: initialTarget.prefetchLocale }) : initialTarget;
	if (!target) scheduleHardNavigationAndThrow(url, "Data navigation failed: rewrite target has no page loader");
	let body;
	try {
		body = await res.json();
	} catch {
		if (options.isHydrationQueryUpdate) return;
		scheduleHardNavigationAndThrow(url, "Data navigation failed: invalid JSON response");
	}
	assertStillCurrent();
	const props = isUnknownRecord(body) ? body : {};
	const rawPageProps = props.pageProps;
	const pageProps = isUnknownRecord(rawPageProps) ? rawPageProps : {};
	if (initialTarget.dataKind === "server") evictPagesDataCache(initialTarget.dataHref);
	if (props.__N_PREVIEW === true || singletonRouter.isPreview === true) evictPagesDataCache(initialTarget.dataHref);
	const redirectDestination = pageProps.__N_REDIRECT;
	if (typeof redirectDestination === "string") handleDataRedirect(redirectDestination, pageProps.__N_REDIRECT_BASE_PATH);
	await renderPagesNavigationTarget(url, target, props, options, assertStillCurrent);
}
/**
* Perform client-side navigation by fetching the page's full HTML and
* extracting `__NEXT_DATA__` plus the page module URL. Used in dev (where
* the per-page inline hydration script does not populate the loader map) and
* as a generic fallback when the data path is not available.
*
* Throws NavigationCancelledError if a newer navigation supersedes this one.
* Throws on hard-navigation failures (non-OK response, missing data) so the
* caller can distinguish success from failure for event emission.
*/
async function navigateClientHtml(url, fetchUrl, controller, navId, assertStillCurrent, options = {}) {
	const browserUrl = options.redirectBrowserHref ?? url;
	if (!window.__VINEXT_ROOT__) {
		window.location.href = browserUrl;
		return;
	}
	let res;
	try {
		res = await fetch(fetchUrl, {
			headers: { Accept: "text/html" },
			signal: controller.signal
		});
	} catch (err) {
		if (err instanceof DOMException && err.name === "AbortError") throw new NavigationCancelledError(url);
		throw err;
	}
	assertStillCurrent();
	if (res.redirected && res.url) {
		const redirectedUrl = resolveSameOriginRedirectedUrl(res.url);
		if (redirectedUrl) throw new InternalNavigationRedirect(redirectedUrl);
	}
	if (!res.ok && res.status !== 404 && !(options.allowNotFoundResponse === true && res.status === 404)) scheduleHardNavigationAndThrow(browserUrl, `Navigation failed: ${res.status} ${res.statusText}`);
	const html = await res.text();
	assertStillCurrent();
	const nextDataJson = extractVinextNextDataJson(html);
	if (!nextDataJson) {
		if (!res.ok && options.allowNotFoundResponse !== true) scheduleHardNavigationAndThrow(browserUrl, `Navigation failed: ${res.status} ${res.statusText}`);
		scheduleHardNavigationAndThrow(url, "Navigation failed: missing __NEXT_DATA__ in response");
	}
	const nextData = parseVinextNextDataJson(nextDataJson);
	if (options.routePattern && nextData.page !== options.routePattern) scheduleHardNavigationAndThrow(browserUrl, "Navigation fallback resolved a different page");
	let nextDataRouteState = options.nextDataRouteState;
	let isDevelopmentNotFound = false;
	if (res.status === 404 && options.allowNotFoundResponse !== true && (nextData.page === "/404" || nextData.page === "/_error") && typeof nextData.notFoundSrcPage === "string") {
		const requestedPathname = getLocalPathname(browserUrl);
		let requestedUrl = null;
		try {
			requestedUrl = new URL(browserUrl, window.location.href);
		} catch {}
		const sourcePathname = requestedPathname ? removeNavigationLocalePrefix(requestedPathname) : null;
		const routeParams = sourcePathname ? extractRouteParamsFromPath(nextData.notFoundSrcPage, sourcePathname) : null;
		if (requestedUrl && routeParams !== null) {
			isDevelopmentNotFound = true;
			nextDataRouteState = {
				page: nextData.notFoundSrcPage,
				query: mergeRouteParamsIntoQuery(parseQueryString(requestedUrl.search), routeParams)
			};
		}
	}
	if (!res.ok && !(options.allowNotFoundResponse === true && res.status === 404) && !isDevelopmentNotFound) scheduleHardNavigationAndThrow(browserUrl, `Navigation failed: ${res.status} ${res.statusText}`);
	const props = nextData.props && typeof nextData.props === "object" ? nextData.props : {};
	const pageProps = Object.assign({}, props.pageProps);
	props.pageProps = pageProps;
	let pageModuleUrl = nextData.__vinext?.pageModuleUrl;
	if (!pageModuleUrl) {
		const moduleMatch = html.match(/import\("([^"]+)"\);\s*\n\s*const PageComponent/);
		const altMatch = html.match(/await import\("([^"]+pages\/[^"]+)"\)/);
		pageModuleUrl = moduleMatch?.[1] ?? altMatch?.[1] ?? void 0;
	}
	let pageModule;
	const loader = window.__VINEXT_PAGE_LOADERS__?.[nextData.page];
	if (loader) pageModule = await loader();
	else if (!pageModuleUrl && isDevelopmentNotFound) pageModule = await import("next/error");
	else if (!pageModuleUrl) scheduleHardNavigationAndThrow(browserUrl, "Navigation failed: no page module URL found");
	else {
		if (!isValidModulePath(pageModuleUrl)) {
			console.error("[vinext] Blocked import of invalid page module path:", pageModuleUrl);
			scheduleHardNavigationAndThrow(browserUrl, "Navigation failed: invalid page module path");
		}
		pageModule = await import(
			/* @vite-ignore */
			pageModuleUrl
);
	}
	assertStillCurrent();
	const PageComponent = pageModule.default;
	if (!isPageComponent(PageComponent)) scheduleHardNavigationAndThrow(browserUrl, "Navigation failed: page module default export is not a component");
	const pageLoaders = window.__VINEXT_PAGE_LOADERS__ ??= {};
	pageLoaders[nextData.page] ??= () => Promise.resolve(pageModule);
	const pagePatterns = window.__VINEXT_PAGE_PATTERNS__ ??= [];
	if (!pagePatterns.includes(nextData.page)) {
		pagePatterns.push(nextData.page);
		const sortedPatterns = sortRoutes(pagePatterns.map((pagePattern) => ({
			pagePattern,
			pattern: routePattern(pagePattern)
		})));
		pagePatterns.splice(0, pagePatterns.length, ...sortedPatterns.map(({ pagePattern }) => pagePattern));
		_cachedPagesRoutePatternKey = null;
		_cachedPagesRoutePattern = void 0;
	}
	const React = (await import("react")).default;
	assertStillCurrent();
	let AppComponent = window.__VINEXT_APP__;
	const appModuleUrl = nextData.__vinext?.appModuleUrl;
	if (!AppComponent && appModuleUrl) {
		if (!isValidModulePath(appModuleUrl)) console.error("[vinext] Blocked import of invalid app module path:", appModuleUrl);
		else try {
			const appModule = await import(
				/* @vite-ignore */
				appModuleUrl
);
			AppComponent = isAppComponent(appModule.default) ? appModule.default : void 0;
			window.__VINEXT_APP__ = AppComponent;
		} catch {}
	}
	assertStillCurrent();
	let element;
	if (AppComponent) element = React.createElement(AppComponent, {
		...props,
		Component: PageComponent,
		router: singletonRouter
	});
	else element = React.createElement(PageComponent, pageProps);
	options.beforeHistoryChange?.();
	const committedNextData = nextDataRouteState ? {
		...nextData,
		...nextDataRouteState
	} : nextData;
	window.__NEXT_DATA__ = committedNextData;
	applyVinextLocaleGlobals(window, committedNextData);
	await renderPagesRouterElement(element, options.scroll);
	assertStillCurrent();
}
/**
* Perform client-side navigation. Prefers the JSON data endpoint when the
* client has a registered code-split loader for the target route (the prod
* hot path); otherwise falls back to fetching the page's full HTML (dev and
* any unmapped route).
*
* Throws NavigationCancelledError if a newer navigation supersedes this one.
* Throws on hard-navigation failures (non-OK response, missing data) so the
* caller can distinguish success from failure for event emission.
*
* `fetchUrl` is the HTML-path fetch URL (already includes locale-root
* fixups). The JSON path derives its own URL from the browser-facing `url`
* because the data endpoint speaks the unprefixed path.
*/
async function navigateClient(url, fetchUrl = url, options = {}, routeUrl = url) {
	if (typeof window === "undefined") return;
	const previousAbortController = routerRuntimeState.activeAbortController;
	if (previousAbortController) queueMicrotask(() => previousAbortController.abort());
	cancelPreviousRenderCommit();
	const controller = new AbortController();
	routerRuntimeState.activeAbortController = controller;
	const navId = ++routerRuntimeState.navigationId;
	let middlewareDataCacheEvictHref = null;
	/** Check if this navigation is still the active one. If not, throw. */
	function assertStillCurrent() {
		if (navId !== routerRuntimeState.navigationId) throw new NavigationCancelledError(url);
	}
	try {
		if (options.allowNotFoundResponse === true) await navigateClientHtml(url, fetchUrl, controller, navId, assertStillCurrent, options);
		else {
			let browserUrl = url;
			let htmlFetchUrl = fetchUrl;
			const routeMasked = options.routeMasked ?? routeUrl !== url;
			const redirectRouteContext = getClientConfigRedirectRouteContext(browserUrl);
			const configRedirect = redirectRouteContext ? await resolveClientConfigRedirect(redirectRouteContext) : null;
			if (configRedirect) {
				const redirectedUrl = configRedirectLeavesBasePath(configRedirect) ? null : resolveLocalRedirectUrl(configRedirect);
				if (!redirectedUrl) scheduleHardNavigationAndThrow(configRedirect, "Navigation redirected externally");
				throw new InternalNavigationRedirect(redirectedUrl);
			}
			let routeLookupUrl = routeUrl;
			let routePattern = options.routePattern;
			if (!routeMasked && hasClientRewriteRules()) {
				const syncConfigRewrite = hasClientAppRouteManifest() ? void 0 : resolveClientConfigRewriteSync(browserUrl);
				const configRewrite = syncConfigRewrite === void 0 ? await resolveClientConfigRewrite(browserUrl) : syncConfigRewrite;
				if (configRewrite?.kind === "document") scheduleHardNavigationAndThrow(browserUrl, "Navigation rewritten to a document route");
				else if (configRewrite?.kind === "rewrite") {
					routeLookupUrl = configRewrite.href;
					htmlFetchUrl = configRewrite.href;
					routePattern = void 0;
				}
			}
			const pagesDataTargetOptions = {
				locale: options.locale,
				routePattern
			};
			const middlewareTargetOptions = { locale: options.locale };
			let dataTarget = resolvePagesDataNavigationTarget(routeLookupUrl, __basePath, pagesDataTargetOptions);
			let middlewareDataResponse;
			let middlewareEffect = null;
			let middlewareRewrittenTarget;
			const middlewareUrl = routeMasked ? browserUrl : routeUrl;
			const middlewareProbeDataHref = getMiddlewarePagesDataFetchUrl(middlewareUrl, dataTarget, routeUrl);
			if (middlewareProbeDataHref !== null) {
				middlewareDataCacheEvictHref = getPagesDataCacheHref(middlewareProbeDataHref);
				try {
					middlewareEffect = await resolveMiddlewareDataEffect(middlewareUrl, controller.signal, dataTarget, routeUrl);
				} catch (err) {
					if (err instanceof DOMException && err.name === "AbortError") throw new NavigationCancelledError(browserUrl);
					throw err;
				}
				if (middlewareEffect?.rewriteTarget) middlewareRewrittenTarget = resolvePagesDataNavigationTarget(middlewareEffect.rewriteTarget, __basePath, middlewareTargetOptions);
				if (middlewareEffect) {
					if (shouldEvictMiddlewareDataCache(middlewareEffect, middlewareRewrittenTarget !== void 0 ? middlewareRewrittenTarget : dataTarget)) middlewareDataCacheEvictHref = middlewareEffect.dataHref;
					else middlewareDataCacheEvictHref = null;
				}
				assertStillCurrent();
			}
			const redirectLocation = middlewareEffect?.redirectLocation ?? null;
			if (redirectLocation) {
				const redirectedUrl = resolveLocalRedirectUrl(redirectLocation);
				if (!redirectedUrl) scheduleHardNavigationAndThrow(redirectLocation, "Navigation redirected externally");
				throw new InternalNavigationRedirect(redirectedUrl);
			} else if (middlewareEffect) {
				if (middlewareEffect.rewriteTarget || !routeMasked) middlewareDataResponse = middlewareEffect.response;
				if (middlewareEffect.rewriteTarget) {
					const rewrittenOwner = resolveDirectHybridClientRouteOwner(middlewareEffect.rewriteTarget, __basePath);
					if (rewrittenOwner === "app" || rewrittenOwner === "document") {
						options.beforeHistoryChange?.();
						scheduleHardNavigationAndThrow(browserUrl, "Navigation rewritten to a non-Pages route");
					}
					const rewrittenTarget = middlewareRewrittenTarget ?? resolvePagesDataNavigationTarget(middlewareEffect.rewriteTarget, __basePath, middlewareTargetOptions);
					if (!rewrittenTarget) {
						options.beforeHistoryChange?.();
						scheduleHardNavigationAndThrow(browserUrl, "Navigation rewritten to a non-Pages route");
					}
					dataTarget = rewrittenTarget;
				}
			}
			if (middlewareEffect && shouldEvictMiddlewareDataCache(middlewareEffect, dataTarget)) middlewareDataCacheEvictHref = middlewareEffect.dataHref;
			else if (middlewareEffect) middlewareDataCacheEvictHref = null;
			if (middlewareEffect?.rewriteTarget) routePattern = void 0;
			if (dataTarget?.dataKind === "static" || dataTarget?.dataKind === "server") await navigateClientData(browserUrl, dataTarget, controller, navId, assertStillCurrent, options, middlewareDataResponse);
			else if (dataTarget) await navigateClientNoData(browserUrl, dataTarget, controller, assertStillCurrent, options);
			else await navigateClientHtml(browserUrl, htmlFetchUrl, controller, navId, assertStillCurrent, {
				...options,
				routePattern
			});
		}
	} finally {
		if (navId === routerRuntimeState.navigationId) routerRuntimeState.activeAbortController = null;
		if (middlewareDataCacheEvictHref !== null) evictPagesDataCache(middlewareDataCacheEvictHref);
	}
}
/**
* Run navigateClient and handle errors: emit routeChangeError on failure,
* and fall back to a hard navigation for non-cancel errors so the browser
* recovers to a consistent state.
*
* Returns:
* - "completed" — navigation finished, caller should emit routeChangeComplete
* - "cancelled" — superseded by a newer navigation, caller should return true
*   without emitting routeChangeComplete (matches Next.js behaviour)
* - "failed" — genuine error, caller should return false (hard nav is already
*   scheduled as recovery)
*/
async function runNavigateClient(fullUrl, resolvedUrl, fetchUrl = fullUrl, options = {}, routeUrl = fullUrl, eventContext) {
	try {
		await navigateClient(fullUrl, fetchUrl, options, routeUrl);
		return "completed";
	} catch (err) {
		if (eventContext?.cancellationEmitted) return "cancelled";
		if (err instanceof InternalNavigationRedirect) return { redirectDestination: err.destination };
		routerEvents.emit("routeChangeError", err, resolvedUrl, { shallow: false });
		if (eventContext) clearActiveNavigationEvent(eventContext);
		if (err instanceof NavigationCancelledError) return "cancelled";
		if (typeof window !== "undefined" && !(err instanceof HardNavigationScheduledError)) window.location.href = options.redirectBrowserHref ?? fullUrl;
		return "failed";
	}
}
/**
* Build the full router value object from the current pathname, query, asPath,
* and a set of navigation methods. Shared by the Pages Router context provider
* and tests so the public router shape stays in sync.
*/
function buildRouterValue(pathname, query, asPath, isReady, methods) {
	const _ssrState = _getSSRContext();
	const nextData = typeof window !== "undefined" ? window.__NEXT_DATA__ : void 0;
	const locale = typeof window === "undefined" ? _ssrState?.locale : window.__VINEXT_LOCALE__;
	const locales = typeof window === "undefined" ? _ssrState?.locales : window.__VINEXT_LOCALES__;
	const defaultLocale = typeof window === "undefined" ? _ssrState?.defaultLocale : window.__VINEXT_DEFAULT_LOCALE__;
	const domainLocales = typeof window === "undefined" ? _ssrState?.domainLocales : nextData?.domainLocales;
	return {
		pathname,
		route: typeof window !== "undefined" ? nextData?.page ?? pathname : pathname,
		query,
		asPath,
		basePath: __basePath,
		locale,
		locales,
		defaultLocale,
		domainLocales,
		isLocaleDomain: typeof window !== "undefined" && domainLocales?.some((domain) => domain.domain === window.location.hostname) === true,
		isReady,
		isPreview: typeof window !== "undefined" ? nextData?.isPreview === true : _ssrState?.isPreview === true,
		isFallback: typeof window !== "undefined" ? nextData?.isFallback === true : _ssrState?.isFallback === true,
		...methods,
		events: routerEvents
	};
}
/** Extract the hash fragment from a URL, including the leading `#`. */
function extractHash(url) {
	const i = url.indexOf("#");
	return i === -1 ? "" : url.slice(i);
}
/** Return the URL with any trailing `#fragment` removed. */
function stripHash(url) {
	const i = url.indexOf("#");
	return i === -1 ? url : url.slice(0, i);
}
/** Notify in-page listeners (e.g. useRouter hooks) that navigation occurred. */
function dispatchNavigateEvent() {
	notifyNextNavigationPagesContext();
	window.dispatchEvent(new CustomEvent("vinext:navigate"));
}
/**
* Update history with the new URL and refresh the hash-only-detection tracker.
* Centralises the `pushState`/`replaceState` branch so callers don't repeat it.
*
* Writes a Next.js-compatible state shape so popstate can detect non-router
* entries, ignore stale Safari-style replays, and recover the active locale
* across browser back/forward. Mirrors `Router.changeState` in
* .nextjs-ref/packages/next/src/shared/lib/router/router.ts (around L1916).
*
* @param mode push or replace
* @param fullUrl absolute URL committed to the browser (with basePath)
* @param navState router-level metadata (`url`, `as`, `options`) the popstate
*        handler needs to honour stickiness — most importantly the active
*        locale and the Next-compatible basePath-prefixed `as` path.
*/
function updateHistory(mode, fullUrl, navState) {
	const previousKey = getRouterStateKey(window.history.state);
	const key = mode === "push" ? createHistoryKey() : previousKey ?? routerRuntimeState.currentHistoryKey ?? createHistoryKey();
	const state = {
		url: navState.url,
		as: navState.as,
		options: navState.options,
		__N: true,
		key
	};
	if (mode === "push") window.history.pushState(state, "", fullUrl);
	else window.history.replaceState(state, "", fullUrl);
	routerRuntimeState.currentHistoryKey = key;
	routerRuntimeState.lastPathnameAndSearch = window.location.pathname + window.location.search;
	routerRuntimeState.lastHash = window.location.hash;
	routerRuntimeState.routerDidNavigate = true;
}
function createHistoryKey() {
	routerRuntimeState.historyKeyCounter += 1;
	return `vinext_${routerRuntimeState.historyKeyCounter.toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
/**
* Throw the canonical "no router instance" error used when a Pages Router
* navigation method (push/replace/back/reload/prefetch/beforePopState) is
* invoked during SSR or prerendering.
*
* Mirrors Next.js's `ServerRouter.push`/`replace`/etc. which all call
* `noRouter()` in `packages/next/src/server/render.tsx`. The error message
* matches Next.js verbatim so userland error handling and docs links work
* unchanged.
*
* Ported from Next.js: packages/next/src/server/render.tsx
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/render.tsx
*/
function throwNoRouterInstance() {
	throw new Error("No router instance found. you should only use \"next/router\" inside the client side of your app. https://nextjs.org/docs/messages/no-router-instance");
}
/**
* Shared client-side navigation flow used by both `useRouter()` and the
* `Router` singleton. The only differences between push/replace are the
* history method (`pushState` vs `replaceState`) and the fact that push saves
* scroll position for back/forward restoration while replace does not.
*
* `onStateUpdate` lets the hook trigger a `setState` re-render at the same
* point that hashChangeComplete/routeChangeComplete fires; the singleton
* passes no callback.
*/
async function performNavigation(url, as, options, mode, onStateUpdate, redirectBrowserHref) {
	if (typeof window === "undefined") throwNoRouterInstance();
	const inputHref = resolveUrl(url);
	const sameOriginPath = isAbsoluteUrl(inputHref) ? toSameOriginPath(inputHref) : null;
	const origin = getWindowOrigin();
	const absoluteHistoryUrl = sameOriginPath === null ? void 0 : origin && inputHref.startsWith(origin) ? inputHref.slice(origin.length) : sameOriginPath;
	const currentRoute = window.__NEXT_DATA__?.page ?? stripBasePath(window.location.pathname, __basePath);
	const currentAs = stripBasePath(window.location.pathname, __basePath) + window.location.search;
	const resolveRelativeRoutePath = (href) => href === "" || /^[/?#]/.test(href) || isAbsoluteUrl(href) ? href : resolvePagesRouterHref(href, {
		pathname: currentRoute,
		asPath: currentAs
	}, __basePath);
	const preparedHistoryHref = (isAbsoluteUrl(inputHref) ? toSameOriginAppPath(inputHref, __basePath) : null) ?? absoluteHistoryUrl ?? resolvePagesRouterHref(inputHref, {
		pathname: currentRoute,
		asPath: currentAs
	}, __basePath);
	const isQueryOnlyString = typeof url === "string" && url.startsWith("?");
	const urlInheritsCurrentPath = typeof url === "string" && (isQueryOnlyString || options?._vinextInterpolateDynamicRoute === true) || typeof url !== "string" && !url.pathname && (hasUrlObjectQuery(url) || typeof url.search === "string" && url.search.length > 0);
	const replaceInheritedLocale = options?.locale !== void 0 && (!as ? urlInheritsCurrentPath || typeof url !== "string" && inheritsVisiblePath(url) : typeof as !== "string" && inheritsVisiblePath(as));
	const credentialedHistoryHref = credentialedSameOriginHref(url);
	const credentialedDisplayHref = credentialedSameOriginHref(as) ?? (!as ? credentialedHistoryHref : void 0);
	as = as ? resolveRelativeRoutePath(resolveUrl(as, true)) : void 0;
	assertSafeNavigationUrl(resolveUrl(url));
	if (as !== void 0) assertSafeNavigationUrl(as);
	const isHydrationQueryUpdate = options?._h === 1;
	const navigationLocale = resolveTransitionLocale(options?.locale);
	const unlocalizedRouteHref = resolveRelativeRoutePath(resolveUrl(isQueryOnlyString ? `${stripBasePath(window.location.pathname, __basePath)}${url}` : url));
	const localRouteHref = isExternalUrl(unlocalizedRouteHref) ? toSameOriginAppPath(unlocalizedRouteHref, __basePath) : unlocalizedRouteHref;
	const implicitDynamicRoute = !isHydrationQueryUpdate && as === void 0 && localRouteHref !== null ? resolveDynamicRouteHref(localRouteHref) : null;
	const routeForNavigation = implicitDynamicRoute?.as ?? unlocalizedRouteHref;
	let resolved = isHydrationQueryUpdate ? normalizeHydrationNavigationUrl(as ?? resolveUrl(url)) : applyNavigationLocale(as ?? resolveUrl(routeForNavigation), navigationLocale, replaceInheritedLocale);
	let resolvedRoute = isHydrationQueryUpdate ? normalizeHydrationNavigationUrl(resolveUrl(url)) : applyNavigationLocale(routeForNavigation, navigationLocale, replaceInheritedLocale);
	let routeIdentityHref = implicitDynamicRoute ? removeNavigationLocalePrefix(implicitDynamicRoute.href) : void 0;
	if (urlInheritsCurrentPath) {
		const internalDynamicRoute = resolveCurrentDynamicRoute(unlocalizedRouteHref, as);
		if (internalDynamicRoute) {
			if (internalDynamicRoute.as) {
				const localizedRoute = applyNavigationLocale(internalDynamicRoute.as, navigationLocale, replaceInheritedLocale);
				if (as === void 0) resolved = localizedRoute;
				resolvedRoute = localizedRoute;
			} else resolvedRoute = internalDynamicRoute.href;
			routeIdentityHref = internalDynamicRoute.href;
		}
	}
	if (isExternalUrl(resolvedRoute)) {
		const localPath = toPreparedSameOriginPath(resolvedRoute);
		if (localPath == null) {
			window.location.href = resolvedRoute;
			return false;
		}
		resolvedRoute = localPath;
	}
	if (isExternalUrl(resolved)) {
		const localPath = toPreparedSameOriginPath(resolved);
		if (localPath == null) {
			if (process.env.NODE_ENV !== "production") throw new Error(`Invalid href: "${toBrowserNavigationHref(resolvedRoute, window.location.href, __basePath)}" and as: "${resolved}", received relative href and external as
See more info: https://nextjs.org/docs/messages/invalid-relative-url-external-as`);
			window.location.href = resolved;
			return false;
		}
		resolved = localPath;
	}
	resolved = normalizePathTrailingSlash(resolved, __trailingSlash);
	resolvedRoute = normalizePathTrailingSlash(resolvedRoute, __trailingSlash);
	let interpolatedRoute = resolvedRoute;
	if (resolvedRoute.includes("[")) {
		const projection = interpolateDynamicRouteHref(resolvedRoute, resolved, typeof url === "string" || url.search || !url.query || typeof url.query === "string" ? void 0 : url.query);
		if (projection?.href) {
			routeIdentityHref ??= removeNavigationLocalePrefix(resolvedRoute);
			interpolatedRoute = projection.href;
			if (as === void 0 && stripHash(resolved).split("?", 1)[0] === projection.routePathname) {
				const remaining = new URLSearchParams();
				const consumed = new Set(projection.params);
				for (const [k, v] of Object.entries(projection.query)) {
					if (consumed.has(k)) continue;
					if (v === void 0) continue;
					if (Array.isArray(v)) v.forEach((entry) => remaining.append(k, entry));
					else remaining.append(k, v);
				}
				const searchStr = remaining.toString();
				const hashStr = extractHash(resolved);
				resolved = normalizePathTrailingSlash(`${projection.href.split(/[?#]/, 1)[0]}${searchStr ? `?${searchStr}` : ""}${hashStr}`, __trailingSlash);
			}
		} else {
			const hrefInterpolationError = projection ? getHrefInterpolationError(resolvedRoute, projection.routePathname, projection.query) : null;
			const hasExplicitHrefPathname = typeof url === "string" || !urlInheritsCurrentPath;
			const isMiddlewareMatch = options?.shallow !== true && getPagesMiddlewareDataHref(resolved, __basePath, { locale: navigationLocale }) !== null;
			if (hrefInterpolationError && hasExplicitHrefPathname && !isMiddlewareMatch) {
				const asPathname = stripHash(resolved).split("?", 1)[0];
				const routePathname = projection?.routePathname ?? stripHash(resolvedRoute).split("?", 1)[0];
				if (asPathname === routePathname) throw hrefInterpolationError;
				throw new HrefInterpolationError(`The provided \`as\` value (${asPathname}) is incompatible with the \`href\` value (${routePathname}). Read more: https://nextjs.org/docs/messages/incompatible-href-as`);
			}
			interpolatedRoute = resolved;
		}
	}
	const full = normalizePathTrailingSlash(toBrowserNavigationHref(resolved, window.location.href, __basePath), __trailingSlash);
	let browserEventUrl = full;
	if (redirectBrowserHref !== void 0) try {
		const parsed = new URL(redirectBrowserHref);
		if (parsed.origin === getWindowOrigin()) browserEventUrl = parsed.pathname + parsed.search + parsed.hash;
	} catch {}
	const fullRouteUrl = interpolatedRoute !== resolved ? normalizePathTrailingSlash(toBrowserNavigationHref(interpolatedRoute, window.location.href, __basePath), __trailingSlash) : full;
	if (routeIdentityHref && !routeIdentityHref.startsWith("/") && !isAbsoluteUrl(routeIdentityHref)) routeIdentityHref = resolvePagesRouterHref(routeIdentityHref, {
		pathname: currentRoute,
		asPath: currentAs
	}, __basePath);
	const routeFetchUrl = routeIdentityHref ? replaceUrlPathname(routeIdentityHref, new URL(fullRouteUrl, window.location.href).pathname) : void 0;
	const errorRouteHtmlFetchUrl = resolvePagesErrorHtmlFetchUrl(url, navigationLocale);
	const htmlFetchUrl = errorRouteHtmlFetchUrl ?? getPagesHtmlFetchUrl(routeFetchUrl ?? fullRouteUrl, navigationLocale);
	const shallow = options?.shallow ?? false;
	const doScroll = options?.scroll !== false;
	const hash = extractHash(resolved);
	const navigateOptions = {
		allowNotFoundResponse: errorRouteHtmlFetchUrl !== null,
		locale: navigationLocale,
		mode,
		scroll: doScroll ? {
			x: 0,
			y: 0
		} : null,
		isHydrationQueryUpdate: options?._h === 1
	};
	if (redirectBrowserHref !== void 0) navigateOptions.redirectBrowserHref = redirectBrowserHref;
	navigateOptions.routeMasked = as !== void 0 && stripHash(interpolatedRoute).split("?", 1)[0] !== stripHash(resolved).split("?", 1)[0];
	if (routeIdentityHref) navigateOptions.routePattern = removeTrailingSlash(stripHash(routeIdentityHref).split("?", 1)[0]);
	const isHashOnlyNavigation = options?._h !== 1 && isHashOnlyChange(full);
	const navStateOptions = { shallow };
	if (navigationLocale !== void 0) navStateOptions.locale = navigationLocale;
	const currentAppUrl = stripBasePath(window.location.pathname, __basePath) + window.location.search;
	const historyRouteUrl = routeIdentityHref ?? (redirectBrowserHref === void 0 ? preparedHistoryHref : interpolatedRoute);
	const absoluteInputHistoryUrl = redirectBrowserHref === void 0 && absoluteHistoryUrl !== void 0 && (__basePath === "" || !hasBasePath(new URL(absoluteHistoryUrl, window.location.href).pathname, __basePath)) ? absoluteHistoryUrl : void 0;
	const historyUrl = historyRouteUrl.startsWith("#") ? currentAppUrl + historyRouteUrl : historyRouteUrl;
	const preparedHistoryAs = resolved.startsWith("#") ? currentAppUrl + resolved : redirectBrowserHref !== void 0 || resolved.startsWith("//") ? resolved : resolvePagesRouterHref(resolved, {
		pathname: currentRoute,
		asPath: currentAs
	}, __basePath);
	const navState = {
		url: credentialedHistoryHref ?? normalizePathTrailingSlash(absoluteInputHistoryUrl === void 0 ? withBasePath(historyUrl, __basePath) : historyUrl, __trailingSlash),
		as: credentialedDisplayHref ?? normalizePathTrailingSlash(withBasePath(preparedHistoryAs, __basePath), __trailingSlash),
		options: navStateOptions
	};
	if (options?._h !== 1) cancelActiveNavigationEvent({ shallow });
	if (isHashOnlyNavigation) {
		if (mode === "push") saveScrollPosition();
		const eventUrl = resolveHashUrl(browserEventUrl);
		routerEvents.emit("hashChangeStart", eventUrl, { shallow });
		updateHistory(mode, resolved.startsWith("#") ? resolved : redirectBrowserHref ?? credentialedDisplayHref ?? full, navState);
		if (doScroll) scrollToHashTarget(extractHash(resolved));
		onStateUpdate?.();
		routerEvents.emit("hashChangeComplete", eventUrl, { shallow });
		dispatchNavigateEvent();
		return true;
	}
	const currentLocale = getCurrentUrlLocale();
	if (mode === "push" && interpolatedRoute !== resolved && stripHash(full) === routerRuntimeState.lastPathnameAndSearch && navigationLocale === currentLocale) mode = "replace";
	const appPath = getLocalPathname(resolved);
	const appPathNorm = appPath !== null ? removeTrailingSlash(appPath) : null;
	const appPathEntry = appPathNorm !== null ? getPagesRouterComponentsMap()[appPathNorm] : void 0;
	if (appPathEntry !== void 0 && "__appRouter" in appPathEntry && appPathEntry.__appRouter) {
		if (mode === "push") window.location.assign(redirectBrowserHref ?? full);
		else window.location.replace(redirectBrowserHref ?? full);
		return new Promise(() => {});
	}
	const rewrites = window.__VINEXT_CLIENT_REWRITES__;
	const hybridOwner = rewrites && (rewrites.beforeFiles.length > 0 || rewrites.afterFiles.length > 0 || rewrites.fallback.length > 0) && hasClientAppRouteManifest() ? (await import("./internal/hybrid-client-route-owner.js")).resolveHybridClientRouteOwner(resolved, __basePath) : resolveDirectHybridClientRouteOwner(resolved, __basePath);
	if (["app", "document"].includes(hybridOwner ?? "")) {
		if (mode === "push") window.location.assign(redirectBrowserHref ?? full);
		else window.location.replace(redirectBrowserHref ?? full);
		return new Promise(() => {});
	}
	if (mode === "push") saveScrollPosition();
	const isQueryUpdating = options?._h === 1;
	const eventContext = isQueryUpdating ? void 0 : {
		cancellationEmitted: false,
		url: browserEventUrl
	};
	if (eventContext) routerRuntimeState.activeNavigationEvent = eventContext;
	if (!isQueryUpdating) routerEvents.emit("routeChangeStart", browserEventUrl, { shallow });
	let beforeHistoryChangeEmitted = false;
	const emitBeforeHistoryChange = () => {
		if (beforeHistoryChangeEmitted) return;
		beforeHistoryChangeEmitted = true;
		routerEvents.emit("beforeHistoryChange", browserEventUrl, { shallow });
		updateHistory(mode, redirectBrowserHref ?? credentialedDisplayHref ?? full, navState);
	};
	if (!shallow) {
		if (reusesMountedConfigRewritePage(full)) emitBeforeHistoryChange();
		navigateOptions.beforeHistoryChange = emitBeforeHistoryChange;
		const result = await runNavigateClient(full, browserEventUrl, redirectBrowserHref ?? htmlFetchUrl, navigateOptions, routeFetchUrl ?? fullRouteUrl, eventContext);
		if (typeof result === "object") {
			if (eventContext) clearActiveNavigationEvent(eventContext);
			return performNavigation(result.redirectDestination, void 0, {
				...options,
				locale: false
			}, mode, onStateUpdate, isAbsoluteOrProtocolRelativeUrl(result.redirectDestination) ? result.redirectDestination : void 0);
		}
		if (result === "cancelled") return true;
		if (result === "failed") return false;
	} else {
		emitBeforeHistoryChange();
		if (doScroll) {
			if (hash) scrollToHashTarget(hash);
			else scrollToPagesRouterPosition({
				x: 0,
				y: 0
			});
		}
	}
	onStateUpdate?.();
	if (!isQueryUpdating) {
		routerEvents.emit("routeChangeComplete", browserEventUrl, { shallow });
		if (eventContext) clearActiveNavigationEvent(eventContext);
	}
	if (doScroll && hash && !shallow) scrollToHashTarget(hash);
	dispatchNavigateEvent();
	return true;
}
/**
* Prefetch the resources needed for a future Pages Router navigation.
*
* When the client has a registered code-split loader for the target route
* (the prod hot path), we warm the page's JS chunk by invoking the loader
* thunk now. Vite's dynamic `import()` machinery is responsible for fetching
* and caching it; the returned Promise is intentionally discarded. SSG routes
* also prefetch their `/_next/data/<buildId>/<page>.json` payload, matching
* Next.js's Pages Router `_isSsg(route)` gate.
*
* When no loader is registered (dev server, or an unmapped route), we fall
* back to the legacy `<link rel="prefetch" as="document">` hint, which lets
* the browser preload the HTML document. This matches the pre-`_next/data`
* behaviour so dev doesn't regress.
*
* Ported from Next.js: `packages/next/src/client/page-loader.ts` `prefetch`
* (the data + chunk parallel prefetch shape).
*/
async function prefetchUrl(url, as) {
	if (typeof document === "undefined") return;
	const displayUrl = as ?? url;
	const dataTarget = resolvePagesDataNavigationTarget(url, __basePath);
	if (dataTarget) {
		const middlewareDataHref = displayUrl === url ? dataTarget.middlewareDataHref : getPagesMiddlewareDataHref(displayUrl, __basePath, {}, url) ?? void 0;
		prefetchPagesData({
			...dataTarget,
			middlewareDataHref
		});
		return;
	}
	await markAppRouteDetectedOnPrefetch(displayUrl, __basePath);
	const link = document.createElement("link");
	link.rel = "prefetch";
	link.href = displayUrl;
	link.as = "document";
	document.head.appendChild(link);
}
/**
* useRouter hook - Pages Router compatible.
*
* Ported from Next.js: packages/next/src/client/router.ts
* https://github.com/vercel/next.js/blob/canary/packages/next/src/client/router.ts
*/
function useRouter() {
	const router = useContext(RouterContext);
	if (router) return router;
	if (typeof window !== "undefined" && window.__VINEXT_PAGE_LOADERS__ !== void 0) return singletonRouter;
	throw new Error("NextRouter was not mounted. https://nextjs.org/docs/messages/next-router-not-mounted");
}
function PagesRouterProvider({ children }) {
	const [{ pathname, query, asPath, isReady }, setState] = useState(getRouterSnapshot);
	useEffect(() => {
		const onNavigate = ((_e) => {
			setState(getRouterSnapshot());
		});
		window.addEventListener("vinext:navigate", onNavigate);
		let cancelled = false;
		const readyTimer = window.setTimeout(() => {
			if (cancelled) return;
			if (markPagesRouterReady()) {
				setState(getRouterSnapshot());
				notifyNextNavigationPagesContext();
			}
		}, 0);
		return () => {
			cancelled = true;
			window.clearTimeout(readyTimer);
			window.removeEventListener("vinext:navigate", onNavigate);
		};
	}, []);
	const router = useMemo(() => buildRouterValue(pathname, query, asPath, isReady, {
		push: singletonRouter.push,
		replace: singletonRouter.replace,
		back: singletonRouter.back,
		forward: singletonRouter.forward,
		reload: singletonRouter.reload,
		prefetch: singletonRouter.prefetch,
		beforePopState: singletonRouter.beforePopState
	}), [
		pathname,
		query,
		asPath,
		isReady
	]);
	const appRouter = useMemo(() => ({
		bfcacheId: "0",
		back() {
			singletonRouter.back();
		},
		forward() {
			if (typeof window === "undefined") throwNoRouterInstance();
			window.history.forward();
		},
		refresh() {
			singletonRouter.reload();
		},
		push(href, options) {
			singletonRouter.push(href, void 0, { scroll: options?.scroll });
		},
		replace(href, options) {
			singletonRouter.replace(href, void 0, { scroll: options?.scroll });
		},
		prefetch(href) {
			singletonRouter.prefetch(href);
		}
	}), []);
	const content = createElement(RouterContext.Provider, { value: router }, createElement(Fragment, null, children, createElement(PagesRouterHydrationMarker)));
	return AppRouterContext ? createElement(AppRouterContext.Provider, { value: appRouter }, content) : content;
}
function isNextRouterState(state) {
	return typeof state === "object" && state !== null && "__N" in state && state.__N === true && "url" in state && typeof state.url === "string" && "as" in state && typeof state.as === "string" && "options" in state && typeof state.options === "object" && state.options !== null;
}
function getRouterStateKey(state) {
	if (!isNextRouterState(state)) return void 0;
	return typeof state.key === "string" ? state.key : void 0;
}
function getTrackedPagesRouterAsPath() {
	const trackedUrl = new URL(routerRuntimeState.lastPathnameAndSearch, window.location.href);
	return removeNavigationLocalePrefix(stripBasePath(trackedUrl.pathname, __basePath) + trackedUrl.search);
}
function handlePagesRouterPopState(e) {
	const browserUrl = window.location.pathname + window.location.search;
	const appUrl = stripBasePath(window.location.pathname, __basePath) + window.location.search;
	const state = e.state;
	const wasFirst = routerRuntimeState.isFirstPopStateEvent;
	routerRuntimeState.isFirstPopStateEvent = false;
	if (state !== null && state !== void 0 && !isNextRouterState(state)) return;
	if (wasFirst && !routerRuntimeState.routerDidNavigate && isNextRouterState(state)) {
		const currentLocale = window.__VINEXT_LOCALE__;
		const stateAs = typeof state.as === "string" ? removeNavigationLocalePrefix(stripHash(toHistoryAppPath(state.as))) : void 0;
		if (state.options?.locale === currentLocale && stateAs === getTrackedPagesRouterAsPath()) return;
	}
	const currentHash = window.location.hash;
	const isHashOnly = browserUrl === routerRuntimeState.lastPathnameAndSearch && (currentHash !== routerRuntimeState.lastHash || currentHash !== "");
	const targetKey = getRouterStateKey(state);
	let forcedScroll;
	if (manualScrollRestoration) {
		const currentKey = routerRuntimeState.currentHistoryKey;
		if (currentKey !== void 0 && currentKey !== targetKey) saveScrollPositionToSessionStorage(currentKey, getWindowScrollPosition());
		if (targetKey !== void 0 && currentKey !== targetKey) forcedScroll = readScrollPositionFromSessionStorage(targetKey) ?? {
			x: 0,
			y: 0
		};
	}
	if (routerRuntimeState.beforePopStateCb !== void 0) {
		const beforePopStateState = isNextRouterState(state) ? {
			url: state.url,
			as: state.as,
			options: state.options
		} : {
			url: appUrl,
			as: appUrl,
			options: { shallow: false }
		};
		if (!routerRuntimeState.beforePopStateCb({ ...beforePopStateState })) return;
	}
	cancelActiveNavigationEvent({ shallow: false });
	if (targetKey !== void 0) routerRuntimeState.currentHistoryKey = targetKey;
	routerRuntimeState.lastPathnameAndSearch = browserUrl;
	routerRuntimeState.lastHash = currentHash;
	if (isHashOnly) {
		const hashUrl = browserUrl + window.location.hash;
		routerEvents.emit("hashChangeStart", hashUrl, { shallow: false });
		scrollToHashTarget(window.location.hash);
		routerEvents.emit("hashChangeComplete", hashUrl, { shallow: false });
		dispatchNavigateEvent();
		return;
	}
	const stateLocale = isNextRouterState(state) ? state.options?.locale : void 0;
	const effectiveLocale = typeof stateLocale === "string" ? stateLocale : window.__VINEXT_LOCALE__;
	const fullEventUrl = browserUrl + window.location.hash;
	const eventContext = {
		cancellationEmitted: false,
		url: fullEventUrl
	};
	routerRuntimeState.activeNavigationEvent = eventContext;
	routerEvents.emit("routeChangeStart", fullEventUrl, { shallow: false });
	let beforeHistoryChangeEmitted = false;
	const emitBeforeHistoryChange = () => {
		if (beforeHistoryChangeEmitted) return;
		beforeHistoryChangeEmitted = true;
		routerEvents.emit("beforeHistoryChange", fullEventUrl, { shallow: false });
	};
	(async () => {
		const scrollTarget = manualScrollRestoration ? forcedScroll ?? readScrollPosition(state) ?? {
			x: 0,
			y: 0
		} : readScrollPosition(state);
		let stateFetchUrl = browserUrl;
		let routePattern;
		let routeMasked = false;
		if (isNextRouterState(state) && typeof state.url === "string" && typeof state.as === "string" && stripHash(state.url) !== stripHash(state.as)) {
			const stateUrl = toHistoryAppPath(state.url);
			const stateAs = toHistoryAppPath(state.as);
			const dynamicRoute = interpolateDynamicRouteHref(stateUrl, removeNavigationLocalePrefix(stateAs));
			const concreteRouteUrl = dynamicRoute?.href || stateUrl;
			const fetchRouteUrl = applyNavigationLocale(concreteRouteUrl, effectiveLocale);
			stateFetchUrl = normalizePathTrailingSlash(withBasePath(fetchRouteUrl, __basePath), __trailingSlash);
			if (dynamicRoute?.href) routePattern = removeTrailingSlash(stripHash(removeNavigationLocalePrefix(stateUrl)).split("?", 1)[0]);
			const routePathname = getLocalPathname(concreteRouteUrl);
			const displayPathname = getLocalPathname(stateAs);
			routeMasked = routePathname === null || displayPathname === null || removeNavigationLocalePrefix(routePathname) !== removeNavigationLocalePrefix(displayPathname);
		}
		const result = await runNavigateClient(browserUrl, fullEventUrl, getPagesHtmlFetchUrl(stateFetchUrl, effectiveLocale), {
			locale: effectiveLocale,
			routePattern,
			routeMasked,
			scroll: scrollTarget,
			beforeHistoryChange: emitBeforeHistoryChange
		}, stateFetchUrl, eventContext);
		if (typeof result === "object") {
			clearActiveNavigationEvent(eventContext);
			await performNavigation(result.redirectDestination, void 0, { locale: false }, "replace", void 0, isAbsoluteOrProtocolRelativeUrl(result.redirectDestination) ? result.redirectDestination : void 0);
			return;
		}
		if (result === "completed") {
			routerEvents.emit("routeChangeComplete", fullEventUrl, { shallow: false });
			clearActiveNavigationEvent(eventContext);
			dispatchNavigateEvent();
		}
	})();
}
setPagesRouterPopStateHandler(handlePagesRouterPopState);
/**
* Wrap a React element in a RouterContext.Provider so that
* next/compat/router's useRouter() returns the real Pages Router value.
*
* The provider owns the reactive Pages Router snapshot so next/router and
* next/compat/router consumers share one context value instead of each hook
* installing its own global URL-change listener.
*
* The PagesRouterCommitBoundary exists for client navigations: its layout
* callback runs scroll restoration at commit time and resolves the navigation
* at the same root-commit boundary Next.js awaits before routeChangeComplete.
* Its onError rejection drives the hard-navigation fallback in runNavigateClient.
* The same boundary intentionally also wraps SSR and initial hydration, where
* callbacks default to noopCommit: a hydration-time render error is caught
* here (React still console.error's it) instead of propagating, matching the
* navigation-path containment.
*/
function wrapWithRouterContext(element, onCommit = noopCommit, onError = noopCommit) {
	const { CommitBoundary, Provider } = getPagesRouterRuntimeComponents();
	let inner = createElement(Provider, null, element);
	if (typeof window !== "undefined" && window.__VINEXT_REACT_STRICT_MODE__ === true) inner = createElement(StrictMode, null, inner);
	return createElement(CommitBoundary, {
		onCommit,
		onError
	}, inner);
}
/**
* Higher-order component that injects the Pages Router `router` instance as
* a `router` prop into a wrapped component. Primarily used by class
* components (which cannot call hooks) to access the router. The wrapped
* component receives the same props as the original, minus `router`, which
* is filled in by the HOC.
*
* Ported from Next.js: packages/next/src/client/with-router.tsx
* https://github.com/vercel/next.js/blob/canary/packages/next/src/client/with-router.tsx
*
* Differences from Next.js:
* - We type the composed component as `ComponentType<P>` instead of
*   `NextComponentType<C, any, P>` because vinext does not expose
*   `NextComponentType` from this shim. The runtime shape (and the props
*   the wrapper forwards) is identical.
* - We forward `getInitialProps` and `origGetInitialProps` from the
*   composed component so `_app` parity holds for class components that
*   define `getInitialProps`.
*/
function withRouter(ComposedComponent) {
	function WithRouterWrapper(props) {
		const merged = {
			router: useRouter(),
			...props
		};
		return createElement(ComposedComponent, merged);
	}
	const composed = ComposedComponent;
	WithRouterWrapper.getInitialProps = composed.getInitialProps;
	WithRouterWrapper.origGetInitialProps = composed.origGetInitialProps;
	if (process.env.NODE_ENV !== "production") WithRouterWrapper.displayName = `withRouter(${composed.displayName || composed.name || "Unknown"})`;
	return WithRouterWrapper;
}
/**
* Pages Router `components` map exposed on the singleton.
*
* In Next.js, `Router.components` doubles as (a) the cached `PrivateRouteInfo`
* keyed by route pattern after a real page render, and (b) a marker store
* (`{ __appRouter: true }`) for App Router routes detected via prefetch (see
* `packages/next/src/shared/lib/router/router.ts:2525`). The Next.js deploy
* test suite asserts the latter through `window.next.router.components`.
*
* vinext only writes the marker variant — the cached-page-info side is handled
* by Vite's module graph + our own loader manifest — but the property must be
* present and mutable so the deploy assertion can find it. The map lives
* behind a `Symbol.for` global so the Link shim's Pages-mode prefetch branch
* writes to the same instance even when Vite resolves the router shim and
* the link shim through different module IDs.
*
* Issue: https://github.com/cloudflare/vinext/issues/1526
*/
const _components = getPagesRouterComponentsMap();
function navigatePagesRouter(url, as, options, mode) {
	if (typeof window === "undefined") throwNoRouterInstance();
	const preparedUrl = prepareUrl(url);
	const preparedAs = as ? prepareUrl(as) : void 0;
	assertSafeNavigationUrl(resolveUrl(preparedUrl));
	if (preparedAs) assertSafeNavigationUrl(resolveUrl(preparedAs));
	return performNavigation(preparedUrl, preparedAs, options, mode);
}
const RouterMethods = {
	router: null,
	readyCallbacks: [],
	ready(callback) {
		callback();
	},
	/** See `_components` comment above for the dual role this map plays. */
	components: _components,
	sdc: getPagesStaticDataCache(),
	push: (url, as, options) => navigatePagesRouter(url, as, options, "push"),
	replace: (url, as, options) => navigatePagesRouter(url, as, options, "replace"),
	back: () => {
		if (typeof window === "undefined") throwNoRouterInstance();
		window.history.back();
	},
	forward: () => {
		if (typeof window === "undefined") throwNoRouterInstance();
		window.history.forward();
	},
	reload: () => {
		if (typeof window === "undefined") throwNoRouterInstance();
		window.location.reload();
	},
	prefetch: (url, as) => {
		if (typeof window === "undefined") throwNoRouterInstance();
		return prefetchUrl(url, as);
	},
	beforePopState: (cb) => {
		if (typeof window === "undefined") throwNoRouterInstance();
		routerRuntimeState.beforePopStateCb = cb;
	},
	events: routerEvents
};
const singletonRouter = Object.defineProperties(RouterMethods, {
	pathname: {
		enumerable: true,
		get() {
			return getPathnameAndQuery().pathname;
		}
	},
	route: {
		enumerable: true,
		get() {
			const { pathname } = getPathnameAndQuery();
			if (typeof window === "undefined") return pathname;
			return window.__NEXT_DATA__?.page ?? pathname;
		}
	},
	query: {
		enumerable: true,
		get() {
			return getPathnameAndQuery().query;
		}
	},
	asPath: {
		enumerable: true,
		get() {
			return getPathnameAndQuery().asPath;
		}
	},
	basePath: {
		enumerable: true,
		value: __basePath,
		writable: false
	},
	locale: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.locale;
			return window.__VINEXT_LOCALE__;
		}
	},
	locales: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.locales;
			return window.__VINEXT_LOCALES__;
		}
	},
	defaultLocale: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.defaultLocale;
			return window.__VINEXT_DEFAULT_LOCALE__;
		}
	},
	domainLocales: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.domainLocales;
			return window.__NEXT_DATA__?.domainLocales;
		}
	},
	isLocaleDomain: {
		enumerable: true,
		get() {
			const domainLocales = typeof window === "undefined" ? _getSSRContext()?.domainLocales : window.__NEXT_DATA__?.domainLocales;
			if (!domainLocales || typeof window === "undefined") return false;
			return domainLocales.some((domain) => domain.domain === window.location.hostname);
		}
	},
	isReady: {
		enumerable: true,
		get() {
			return isPagesRouterReady() && (typeof window === "undefined" || window.__NEXT_HYDRATED === true);
		}
	},
	isPreview: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.isPreview === true;
			return window.__NEXT_DATA__?.isPreview === true;
		}
	},
	isFallback: {
		enumerable: true,
		get() {
			if (typeof window === "undefined") return _getSSRContext()?.isFallback === true;
			return window.__NEXT_DATA__?.isFallback === true;
		}
	}
});
routerRuntimeState.publicRouter = singletonRouter;
const deprecatedRouterEvents = [
	"routeChangeStart",
	"beforeHistoryChange",
	"routeChangeComplete",
	"routeChangeError",
	"hashChangeStart",
	"hashChangeComplete"
];
if (!routerRuntimeState.deprecatedEventBridgeInstalled) {
	routerRuntimeState.deprecatedEventBridgeInstalled = true;
	for (const event of deprecatedRouterEvents) {
		const eventField = `on${event.charAt(0).toUpperCase()}${event.substring(1)}`;
		routerEvents.on(event, (...args) => {
			const handler = (routerRuntimeState.publicRouter ?? singletonRouter)[eventField];
			if (typeof handler === "function") try {
				handler(...args);
			} catch (err) {
				console.error(`Error when running the Router event: ${eventField}`);
				console.error(err instanceof Error ? `${err.message}\n${err.stack}` : String(err));
			}
		});
	}
}
if (typeof window !== "undefined") {
	installPagesRouterRuntime();
	installWindowNext({ router: singletonRouter });
}
const _PAGES_NAVIGATION_ACCESSOR_KEY = Symbol.for("vinext.navigation.pagesNavigationContextAccessor");
globalThis[_PAGES_NAVIGATION_ACCESSOR_KEY] = getPagesNavigationContext;
/**
* Constructible named export matching `next/router`'s Router class surface.
* Vinext owns one browser history runtime, so instances delegate to that
* shared runtime while preserving the class/static-events API used by apps.
*/
var Router = class {
	static events = routerEvents;
	constructor(..._args) {}
	get route() {
		return singletonRouter.route;
	}
	get pathname() {
		return singletonRouter.pathname;
	}
	get query() {
		return singletonRouter.query;
	}
	get asPath() {
		return singletonRouter.asPath;
	}
	get basePath() {
		return singletonRouter.basePath;
	}
	get locale() {
		return singletonRouter.locale;
	}
	get locales() {
		return singletonRouter.locales;
	}
	get defaultLocale() {
		return singletonRouter.defaultLocale;
	}
	get domainLocales() {
		return singletonRouter.domainLocales;
	}
	get isLocaleDomain() {
		return singletonRouter.isLocaleDomain;
	}
	get isReady() {
		return singletonRouter.isReady;
	}
	get isPreview() {
		return singletonRouter.isPreview;
	}
	get isFallback() {
		return singletonRouter.isFallback;
	}
	get events() {
		return singletonRouter.events;
	}
	get components() {
		return singletonRouter.components;
	}
	get sdc() {
		return singletonRouter.sdc;
	}
	push(url, as, options) {
		return singletonRouter.push(url, as, options);
	}
	replace(url, as, options) {
		return singletonRouter.replace(url, as, options);
	}
	reload() {
		singletonRouter.reload();
	}
	back() {
		singletonRouter.back();
	}
	forward() {
		singletonRouter.forward();
	}
	prefetch(url, as) {
		return singletonRouter.prefetch(url, as);
	}
	beforePopState(cb) {
		singletonRouter.beforePopState(cb);
	}
};
//#endregion
export { Router, initializePagesRouterReadyFromNextData as _initializePagesRouterReadyFromNextData, markPagesRouterReady as _markPagesRouterReady, _registerRouterStateAccessors, applyNavigationLocale, singletonRouter as default, getPagesNavigationContext, getPagesNavigationIsReadyFromSerializedState, isExternalUrl, isHashOnlyChange, setSSRContext, useRouter, withRouter, wrapWithRouterContext };
