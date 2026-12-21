import { stripBasePath } from "../utils/base-path.js";
import { getPprFallbackShellState, markPprFallbackShellDynamicBoundary } from "./ppr-fallback-shell.js";
import { AppRouterContext } from "./internal/app-router-context.js";
import { PUBLIC_INITIAL_BFCACHE_ID } from "../server/app-bfcache-id.js";
import { ReadonlyURLSearchParams } from "./readonly-url-search-params.js";
import { BailoutToCSRError, DynamicServerError, HTTP_ERROR_FALLBACK_ERROR_CODE, RedirectType, decodeRedirectError, forbidden, getAccessFallbackHTTPStatus, isBailoutToCSRError, isDynamicServerError, isHTTPAccessFallbackError, isNextRouterError, isRedirectError, notFound, permanentRedirect, redirect, unauthorized, unstable_rethrow } from "./navigation-errors.js";
import { getPagesNavigationContext } from "./internal/pages-router-accessor.js";
import { GLOBAL_ACCESSORS_KEY, ServerInsertedHTMLContext, _registerStateAccessors, clearClientHydrationContext, clearServerInsertedHTML, flushServerInsertedHTML, getBfcacheIdMapContext, getBfcacheSegmentIdContext, getLayoutSegmentContext, getNavigationContext, registerServerInsertedHTMLCallback, renderServerInsertedHTML, setNavigationContext } from "./navigation-context-state.js";
import { UnrecognizedActionError, unstable_isUnrecognizedActionError } from "./unrecognized-action-error.js";
import * as React$1 from "react";
//#region src/shims/navigation.ts
/**
* next/navigation shim
*
* App Router navigation hooks. These work on both server (RSC) and client.
* Server-side: reads from a request context set by the RSC handler.
* Client-side: reads the shared client navigation state, or the Pages Router
* state when a Pages page uses these hooks.
*
* Like Next.js' `client/components/navigation.ts`, this module holds no App
* Router navigation machinery. The runtime that fetches, prefetches, writes
* history and scrolls lives in `app-router-navigation.ts`, which only the App
* Router browser entry and the shims that navigate import, so Pages Router
* pages that use these hooks don't load it.
*/
/**
* Read the child segments for a parallel route below the current layout.
* Returns [] if no context is available (RSC environment, outside React tree)
* or if the requested key is not present in the segment map.
*/
function useChildSegments(parallelRoutesKey = "children") {
	const ctx = getLayoutSegmentContext();
	if (!ctx) return [];
	try {
		return (React$1.useContext(ctx)[parallelRoutesKey] ?? []).filter((segment) => !segment.startsWith("__PAGE__"));
	} catch {
		return [];
	}
}
const _READONLY_SEARCH_PARAMS = Symbol.for("vinext.navigation.readonlySearchParams");
const _READONLY_SEARCH_PARAMS_SOURCE = Symbol.for("vinext.navigation.readonlySearchParamsSource");
const _READONLY_SEARCH_PARAMS_SOURCE_KEY = Symbol.for("vinext.navigation.readonlySearchParamsSourceKey");
const PAGES_NAVIGATION_NOTIFY_KEY = Symbol.for("vinext.navigation.pagesNavigationNotify");
const isServer = typeof window === "undefined";
/** basePath from next.config.js, injected by the plugin at build time */
const __basePath = process.env.__NEXT_ROUTER_BASEPATH ?? "";
const _CLIENT_NAV_STATE_KEY = Symbol.for("vinext.clientNavigationState");
function getClientNavigationState() {
	if (isServer) return null;
	const globalState = window;
	globalState[_CLIENT_NAV_STATE_KEY] ??= {
		listeners: /* @__PURE__ */ new Set(),
		cachedSearch: window.location.search,
		cachedReadonlySearchParams: new ReadonlyURLSearchParams(window.location.search),
		cachedPathname: stripBasePath(window.location.pathname, __basePath),
		clientParams: {},
		clientParamsJson: "{}",
		pendingClientParams: null,
		pendingClientParamsJson: null,
		pendingPathname: null,
		pendingPathnameNavId: null,
		originalPushState: window.history.pushState.bind(window.history),
		originalReplaceState: window.history.replaceState.bind(window.history),
		patchInstalled: false,
		routerHistoryWriteDepth: 0,
		routerHistoryWrite: null,
		hasPendingNavigationUpdate: false,
		suppressUrlNotifyCount: 0,
		navigationSnapshotActiveCount: 0
	};
	return globalState[_CLIENT_NAV_STATE_KEY];
}
function notifyNavigationListeners() {
	const state = getClientNavigationState();
	if (!state) return;
	for (const fn of state.listeners) fn();
}
if (!isServer) globalThis[PAGES_NAVIGATION_NOTIFY_KEY] = notifyNavigationListeners;
let _cachedEmptyServerSearchParams = null;
const _readonlyPagesSearchParamsCache = /* @__PURE__ */ new WeakMap();
let _cachedReadonlyPagesSearchParamsKey = null;
let _cachedReadonlyPagesSearchParams = null;
function getReadonlyPagesSearchParams(searchParams) {
	const cached = _readonlyPagesSearchParamsCache.get(searchParams);
	if (cached) return cached;
	const key = searchParams.toString();
	if (_cachedReadonlyPagesSearchParamsKey === key && _cachedReadonlyPagesSearchParams) {
		_readonlyPagesSearchParamsCache.set(searchParams, _cachedReadonlyPagesSearchParams);
		return _cachedReadonlyPagesSearchParams;
	}
	const readonly = new ReadonlyURLSearchParams(searchParams);
	_readonlyPagesSearchParamsCache.set(searchParams, readonly);
	_cachedReadonlyPagesSearchParamsKey = key;
	_cachedReadonlyPagesSearchParams = readonly;
	return readonly;
}
/**
* Get cached pathname snapshot for useSyncExternalStore.
* Note: Returns cached value from ClientNavigationState, not live window.location.
* The cache is updated by syncCommittedUrlStateFromLocation() after navigation commits.
* This ensures referential stability and prevents infinite re-renders.
* External pushState/replaceState while URL notifications are suppressed won't
* be visible until the next commit.
*/
function getPathnameSnapshot() {
	const pagesCtx = getPagesNavigationContext();
	if (pagesCtx) return pagesCtx.pathname;
	return getClientNavigationState()?.cachedPathname ?? "/";
}
let _cachedEmptyClientSearchParams = null;
/**
* Get cached search params snapshot for useSyncExternalStore.
* Note: Returns cached value from ClientNavigationState, not live window.location.search.
* The cache is updated by syncCommittedUrlStateFromLocation() after navigation commits.
* This ensures referential stability and prevents infinite re-renders.
* External pushState/replaceState while URL notifications are suppressed won't
* be visible until the next commit.
*/
function getSearchParamsSnapshot() {
	const hasAppContext = getNavigationContext() !== null;
	const pagesCtx = getPagesNavigationContext();
	if (!hasAppContext && pagesCtx) return getReadonlyPagesSearchParams(pagesCtx.searchParams);
	const state = getClientNavigationState();
	if (state) {
		if (hasAppContext) adoptHydrationSearchParams(state);
		return state.cachedReadonlySearchParams;
	}
	if (_cachedEmptyClientSearchParams === null) _cachedEmptyClientSearchParams = new ReadonlyURLSearchParams();
	return _cachedEmptyClientSearchParams;
}
let _comparedHydrationSearchParams = null;
/**
* Keep the hydrated search params object when the browser URL has the same
* query. React compares the two snapshots by identity once hydrated, so a new
* object would re-render every useSearchParams() caller and re-run effects
* keyed on it, where Next.js keeps one object from the first render.
*/
function adoptHydrationSearchParams(state) {
	const hydrated = getServerSearchParamsSnapshot();
	if (hydrated === state.cachedReadonlySearchParams) return;
	if (hydrated === _comparedHydrationSearchParams) return;
	_comparedHydrationSearchParams = hydrated;
	if (hydrated.toString() === state.cachedReadonlySearchParams.toString()) state.cachedReadonlySearchParams = hydrated;
}
function syncCommittedUrlStateFromLocation() {
	const state = getClientNavigationState();
	if (!state) return false;
	let changed = false;
	const pathname = stripBasePath(window.location.pathname, __basePath);
	if (pathname !== state.cachedPathname) {
		state.cachedPathname = pathname;
		changed = true;
	}
	const search = window.location.search;
	if (search !== state.cachedSearch) {
		state.cachedSearch = search;
		state.cachedReadonlySearchParams = new ReadonlyURLSearchParams(search);
		changed = true;
	}
	return changed;
}
function getServerSearchParamsSnapshot() {
	const ctx = getNavigationContext();
	if (!ctx) {
		const pagesCtx = getPagesNavigationContext();
		if (pagesCtx) return getReadonlyPagesSearchParams(pagesCtx.searchParams);
		if (_cachedEmptyServerSearchParams === null) _cachedEmptyServerSearchParams = new ReadonlyURLSearchParams();
		return _cachedEmptyServerSearchParams;
	}
	const source = ctx.searchParams;
	const cached = ctx[_READONLY_SEARCH_PARAMS];
	const cachedSource = ctx[_READONLY_SEARCH_PARAMS_SOURCE];
	if (cached && cachedSource === source) return cached;
	const sourceKey = source.toString();
	if (cached && ctx[_READONLY_SEARCH_PARAMS_SOURCE_KEY] === sourceKey) {
		ctx[_READONLY_SEARCH_PARAMS_SOURCE] = source;
		return cached;
	}
	const readonly = new ReadonlyURLSearchParams(source);
	ctx[_READONLY_SEARCH_PARAMS] = readonly;
	ctx[_READONLY_SEARCH_PARAMS_SOURCE] = source;
	ctx[_READONLY_SEARCH_PARAMS_SOURCE_KEY] = sourceKey;
	return readonly;
}
/**
* Mark a navigation snapshot as active. Called before startTransition
* in renderNavigationPayload. While active, hooks prefer the snapshot
* context value over useSyncExternalStore. Uses a counter (not boolean)
* to handle overlapping navigations — rapid clicks can interleave
* activate/deactivate if multiple transitions are in flight.
*/
function activateNavigationSnapshot() {
	const state = getClientNavigationState();
	if (state) state.navigationSnapshotActiveCount++;
}
const _EMPTY_PARAMS = {};
const _CLIENT_NAV_RENDER_CTX_KEY = Symbol.for("vinext.clientNavigationRenderContext");
function getClientNavigationRenderContext() {
	if (typeof React$1.createContext !== "function") return null;
	const globalState = globalThis;
	if (!globalState[_CLIENT_NAV_RENDER_CTX_KEY]) globalState[_CLIENT_NAV_RENDER_CTX_KEY] = React$1.createContext(null);
	return globalState[_CLIENT_NAV_RENDER_CTX_KEY] ?? null;
}
/** @internal */
function useClientNavigationRenderSnapshot() {
	const ctx = getClientNavigationRenderContext();
	if (!ctx || typeof React$1.useContext !== "function") return null;
	try {
		return React$1.useContext(ctx);
	} catch {
		return null;
	}
}
/**
* @param renderedPathAndSearch The path and query the server rendered for this
* navigation (`X-Vinext-Rendered-Path-And-Search`), when known.
*/
function createClientNavigationRenderSnapshot(href, params, renderedPathAndSearch) {
	const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost";
	const url = new URL(href, origin);
	return {
		pathname: stripBasePath(url.pathname, __basePath),
		search: url.search,
		searchParams: new ReadonlyURLSearchParams(url.search),
		params,
		...renderedPathAndSearch != null ? { renderedSearch: new URL(renderedPathAndSearch, origin).search } : {}
	};
}
function createSnapshotPathAndSearch(snapshot) {
	return snapshot.pathname + snapshot.search;
}
let _fallbackClientParams = _EMPTY_PARAMS;
let _fallbackClientParamsJson = "{}";
function setClientParams(params) {
	const state = getClientNavigationState();
	if (!state) {
		const json = JSON.stringify(params);
		if (json !== _fallbackClientParamsJson) {
			_fallbackClientParams = params;
			_fallbackClientParamsJson = json;
		}
		return;
	}
	const json = JSON.stringify(params);
	if (json !== state.clientParamsJson) {
		state.clientParams = params;
		state.clientParamsJson = json;
		state.pendingClientParams = null;
		state.pendingClientParamsJson = null;
		notifyNavigationListeners();
	}
}
function replaceClientParamsWithoutNotify(params) {
	const state = getClientNavigationState();
	if (!state) return;
	const json = JSON.stringify(params);
	if (json !== state.clientParamsJson && json !== state.pendingClientParamsJson) {
		state.pendingClientParams = params;
		state.pendingClientParamsJson = json;
		state.hasPendingNavigationUpdate = true;
	}
}
/** Get the current client params (for testing referential stability). */
function getClientParams() {
	return getClientNavigationState()?.clientParams ?? _fallbackClientParams;
}
/**
* Set the pending pathname for client-side navigation.
* Strips the base path before storing. Associates the pathname with the given navId
* so only that navigation (or a newer one) can clear it.
*/
function setPendingPathname(pathname, navId) {
	const state = getClientNavigationState();
	if (!state) return;
	state.pendingPathname = stripBasePath(pathname, __basePath);
	state.pendingPathnameNavId = navId;
}
/**
* Clear the pending pathname, but only if the given navId matches the one
* that set it, or if pendingPathnameNavId is null (no active owner).
* This prevents superseded navigations from clearing state belonging to newer navigations.
*/
function clearPendingPathname(navId) {
	const state = getClientNavigationState();
	if (!state) return;
	if (state.pendingPathnameNavId === null || state.pendingPathnameNavId === navId) {
		state.pendingPathname = null;
		state.pendingPathnameNavId = null;
	}
}
function getClientParamsSnapshot() {
	const state = getClientNavigationState();
	const ctx = getNavigationContext();
	if (ctx) return ctx.params;
	const pagesCtx = getPagesNavigationContext();
	if (pagesCtx) return pagesCtx.params;
	return state?.clientParams ?? _EMPTY_PARAMS;
}
function getServerParamsSnapshot() {
	const ctx = getNavigationContext();
	if (ctx) return ctx.params;
	const pagesCtx = getPagesNavigationContext();
	if (pagesCtx) return pagesCtx.params;
	return _EMPTY_PARAMS;
}
function subscribeToNavigation(cb) {
	const state = getClientNavigationState();
	if (!state) return () => {};
	state.listeners.add(cb);
	return () => {
		state.listeners.delete(cb);
	};
}
/**
* Returns the current pathname.
* Server: from request context. Client: from window.location.
*/
function usePathname() {
	if (isServer) {
		markPprFallbackShellDynamicBoundary();
		const ctx = getNavigationContext();
		if (ctx) return ctx.pathname;
		const pagesCtx = getPagesNavigationContext();
		return pagesCtx ? pagesCtx.pathname : "/";
	}
	const renderSnapshot = useClientNavigationRenderSnapshot();
	const pathname = React$1.useSyncExternalStore(subscribeToNavigation, getPathnameSnapshot, () => {
		const ctx = getNavigationContext();
		if (ctx) return ctx.pathname;
		const pagesCtx = getPagesNavigationContext();
		return pagesCtx ? pagesCtx.pathname : "/";
	});
	if (renderSnapshot && (getClientNavigationState()?.navigationSnapshotActiveCount ?? 0) > 0) return renderSnapshot.pathname;
	return pathname;
}
/**
* Returns the current search params as a read-only URLSearchParams.
*/
function useSearchParams() {
	if (isServer) {
		const ctx = getNavigationContext();
		if (ctx?.isStaticGeneration === true && ctx.isForceStatic !== true && getPprFallbackShellState() === null) throw new BailoutToCSRError("useSearchParams()");
		const gate = ctx?.searchParamsGate;
		if (gate) {
			React$1.use(gate.decided);
			if (gate.decision === "bailout") throw new BailoutToCSRError("useSearchParams()");
		}
		markPprFallbackShellDynamicBoundary();
		return getServerSearchParamsSnapshot();
	}
	const renderSnapshot = useClientNavigationRenderSnapshot();
	const searchParams = React$1.useSyncExternalStore(subscribeToNavigation, getSearchParamsSnapshot, getServerSearchParamsSnapshot);
	if (renderSnapshot && (getClientNavigationState()?.navigationSnapshotActiveCount ?? 0) > 0) return renderSnapshot.searchParams;
	return searchParams;
}
/**
* Returns the dynamic params for the current route.
*/
function useParams() {
	if (isServer) {
		markPprFallbackShellDynamicBoundary();
		return getServerParamsSnapshot();
	}
	const renderSnapshot = useClientNavigationRenderSnapshot();
	const params = React$1.useSyncExternalStore(subscribeToNavigation, getClientParamsSnapshot, getServerParamsSnapshot);
	if (renderSnapshot && (getClientNavigationState()?.navigationSnapshotActiveCount ?? 0) > 0) return renderSnapshot.params;
	return params;
}
/**
* Commit pending client navigation state to committed snapshots.
*
* navId is optional: callers that don't own pendingPathname (for example,
* superseded pre-paint cleanup) may pass undefined to flush URL/params state
* without clearing pendingPathname owned by the active navigation. Such callers
* must opt in explicitly if they also own an activated render snapshot.
*/
function commitClientNavigationState(navId, options) {
	if (isServer) return;
	const state = getClientNavigationState();
	if (!state) return;
	if ((options?.releaseSnapshot ?? navId !== void 0) && state.navigationSnapshotActiveCount > 0) state.navigationSnapshotActiveCount -= 1;
	const urlChanged = syncCommittedUrlStateFromLocation();
	let paramsChanged = false;
	if (state.pendingClientParams !== null && state.pendingClientParamsJson !== null) {
		state.clientParams = state.pendingClientParams;
		state.clientParamsJson = state.pendingClientParamsJson;
		state.pendingClientParams = null;
		state.pendingClientParamsJson = null;
		paramsChanged = true;
	}
	if (state.pendingPathnameNavId === null || navId !== void 0 && state.pendingPathnameNavId === navId) {
		state.pendingPathname = null;
		state.pendingPathnameNavId = null;
	}
	const shouldNotify = urlChanged || state.hasPendingNavigationUpdate;
	state.hasPendingNavigationUpdate = false;
	if (urlChanged || paramsChanged) clearClientHydrationContext();
	if (shouldNotify) notifyNavigationListeners();
}
function formatPublicBfcacheId(value) {
	if (!value || value === "0") return PUBLIC_INITIAL_BFCACHE_ID;
	return value;
}
function readBfcacheIdFromContext() {
	const segmentContext = getBfcacheSegmentIdContext();
	const idMapContext = getBfcacheIdMapContext();
	if (!segmentContext || !idMapContext || typeof React$1.useContext !== "function") return formatPublicBfcacheId(null);
	try {
		const segmentId = React$1.useContext(segmentContext);
		const idMap = React$1.useContext(idMapContext);
		return formatPublicBfcacheId(segmentId !== null ? idMap?.[segmentId] : null);
	} catch (error) {
		if (process.env.NODE_ENV !== "production") console.warn("[vinext] readBfcacheIdFromContext failed:", error);
		return formatPublicBfcacheId(null);
	}
}
/**
* App Router's useRouter — returns push/replace/back/forward/refresh.
* Different from Pages Router's useRouter (next/router).
*
* Preserves the mounted AppRouterContext router as the authority for methods
* and layers the nearest segment's contextual `bfcacheId` on top.
*/
function useRouter() {
	if (!AppRouterContext || typeof React$1.useContext !== "function" || typeof React$1.useMemo !== "function") throw new Error("invariant expected app router to be mounted");
	const router = React$1.useContext(AppRouterContext);
	if (router === null) throw new Error("invariant expected app router to be mounted");
	const bfcacheId = readBfcacheIdFromContext();
	return React$1.useMemo(() => ({
		...router,
		bfcacheId
	}), [router, bfcacheId]);
}
/**
* Returns the active child segment one level below the layout where it's called.
*
* Returns the first segment from the route tree below this layout, including
* route groups (e.g., "(marketing)") and resolved dynamic params. Returns null
* if at the leaf (no child segments).
*
* @param parallelRoutesKey - Which parallel route to read (default: "children")
*/
function useSelectedLayoutSegment(parallelRoutesKey) {
	const segments = useSelectedLayoutSegments(parallelRoutesKey);
	if (segments.length === 0) return null;
	return parallelRoutesKey === void 0 || parallelRoutesKey === "children" ? segments[0] : segments[segments.length - 1];
}
/**
* Returns all active segments below the layout where it's called.
*
* Each layout in the App Router tree wraps its children with a
* LayoutSegmentProvider whose value is a map of parallel route key to
* segment arrays. The "children" key is the default parallel route.
*
* @param parallelRoutesKey - Which parallel route to read (default: "children")
*/
function useSelectedLayoutSegments(parallelRoutesKey) {
	if (isServer) markPprFallbackShellDynamicBoundary();
	return useChildSegments(parallelRoutesKey);
}
/**
* useServerInsertedHTML — inject HTML during SSR from client components.
*
* Used by CSS-in-JS libraries (styled-components, emotion, StyleX) to inject
* <style> tags during SSR so styles appear in the initial HTML (no FOUC).
*
* The callback is called once after each SSR render pass. The returned JSX/HTML
* is serialized and injected into the HTML stream.
*
* Usage (in a "use client" component wrapping children):
*   useServerInsertedHTML(() => {
*     const styles = sheet.getStyleElement();
*     sheet.instance.clearTag();
*     return <>{styles}</>;
*   });
*/
function useServerInsertedHTML(callback) {
	if (typeof document !== "undefined") return;
	registerServerInsertedHTMLCallback(callback);
}
//#endregion
export { BailoutToCSRError, DynamicServerError, GLOBAL_ACCESSORS_KEY, HTTP_ERROR_FALLBACK_ERROR_CODE, ReadonlyURLSearchParams, RedirectType, ServerInsertedHTMLContext, UnrecognizedActionError, __basePath, _registerStateAccessors, activateNavigationSnapshot, clearPendingPathname, clearServerInsertedHTML, commitClientNavigationState, createClientNavigationRenderSnapshot, createSnapshotPathAndSearch, decodeRedirectError, flushServerInsertedHTML, forbidden, getAccessFallbackHTTPStatus, getBfcacheIdMapContext, getBfcacheSegmentIdContext, getClientNavigationRenderContext, getClientNavigationState, getClientParams, getLayoutSegmentContext, getNavigationContext, isBailoutToCSRError, isDynamicServerError, isHTTPAccessFallbackError, isNextRouterError, isRedirectError, notFound, permanentRedirect, redirect, renderServerInsertedHTML, replaceClientParamsWithoutNotify, setClientParams, setNavigationContext, setPendingPathname, unauthorized, unstable_isUnrecognizedActionError, unstable_rethrow, useClientNavigationRenderSnapshot, useParams, usePathname, useRouter, useSearchParams, useSelectedLayoutSegment, useSelectedLayoutSegments, useServerInsertedHTML };
