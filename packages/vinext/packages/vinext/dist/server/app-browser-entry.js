import { VINEXT_MOUNTED_LAYOUTS_HEADER, VINEXT_PARAMS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, VINEXT_RSC_REDIRECT_HEADER, VINEXT_RSC_REDIRECT_TYPE_HEADER } from "./headers.js";
import { AppRouterContext } from "../shims/internal/app-router-context.js";
import { installWindowNext, setWindowNextInternalSourcePage } from "../client/window-next.js";
import { retryScrollTo, scrollToHashTargetOnNextFrame } from "../shims/hash-scroll.js";
import { VINEXT_RSC_COMPATIBILITY_ID_HEADER, VINEXT_RSC_CONTENT_TYPE, createRscRequestHeaders, createRscRequestUrl, formatRscRequestPath, isRscCompatibilityIdCompatible } from "./app-rsc-cache-busting.js";
import { clearAppNavigationFailureTarget, installAppNavigationFailureListeners } from "../client/app-nav-failure-handler.js";
import { notifyAppRouterTransitionStart } from "../client/instrumentation-client-state.js";
import "../client/instrumentation-client.js";
import { createNavigationRuntimeRouteManifestLoader, getNavigationRuntime, loadNavigationRuntimeRouteManifest, registerNavigationRuntimeBootstrap, registerNavigationRuntimeFunctions } from "../client/navigation-runtime.js";
import { decodeRedirectError, isRedirectError } from "../shims/navigation-errors.js";
import { getBfcacheIdMapContext, getNavigationContext, setNavigationContext } from "../shims/navigation-context-state.js";
import { __basePath, activateNavigationSnapshot, commitClientNavigationState, createClientNavigationRenderSnapshot, createSnapshotPathAndSearch, getClientNavigationRenderContext, replaceClientParamsWithoutNotify, setClientParams, setPendingPathname, useRouter } from "../shims/navigation.js";
import { AppElementsWire } from "./app-elements-wire.js";
import { getMountedSlotIdsHeader, resolveVisitedResponseInterceptionContext } from "./app-elements.js";
import { resolveManifestNavigationInterceptionContext, resolveMiddlewareRewriteNavigationInterceptionContext } from "./app-browser-interception-context.js";
import { createBfcacheSegmentIdentityMap, createInitialBfcacheIdMap } from "./app-bfcache-identity.js";
import { isExternalHistoryState, readHistoryStateActiveRoutePaths, readHistoryStatePreviousNextUrl, resolveActiveRoutePaths } from "./app-history-state.js";
import { AppBrowserMpaNavigationScheduler } from "./app-browser-mpa-navigation.js";
import { stripRscCompletionMetadataResponse } from "./rsc-completion-metadata.js";
import { blockDangerousStreamedRscRedirect } from "./app-browser-rsc-redirect.js";
import { navigationPlanner } from "./navigation-planner.js";
import { beginAppRouterScrollIntent, consumeAppRouterScrollIntent } from "../shims/app-router-scroll-state.js";
import { DYNAMIC_NAVIGATION_CACHE_TTL, PREFETCH_CACHE_TTL, appRouterInstance, consumePrefetchResponse, consumePrefetchResponseForNavigation, createCachedRscResponseSnapshot, deletePrefetchResponseSnapshot, disableNavigationResponsePrefetchCacheReuse, getMountedSlotsHeader, getPrefetchCache, hasPrefetchCacheEntryForNavigation, invalidateDynamicPrefetchCache, invalidatePrefetchCache, invalidateVisitedResponsePrefetches, parseRenderedPathAndSearchHeader, preloadHybridClientRouteOwner, pushHistoryStateWithoutNotify, replaceHistoryStateWithoutNotify, resolveLoadedHybridClientRewriteHref, resolvePrefetchCacheEntryMountedSlotsHeader, restoreRscResponse, saveScrollPosition, seedPrefetchResponseSnapshot, setMountedSlotsHeader, trackAppRouterNavigationInFlight } from "../shims/app-router-navigation.js";
import { AppRouterScrollCommitProvider } from "../shims/app-router-scroll.js";
import { BfcacheIdentityMapContext, bindAppElementsRenderedSearch, isBfcacheIdentityRetained, setAppElementsRenderedSearch } from "../shims/slot.js";
import DefaultGlobalError from "../shims/default-global-error.js";
import { DevRecoveryBoundary, GlobalErrorBoundary, RedirectBoundary } from "../shims/error-boundary.js";
import { createDiscardedServerActionRefreshScheduler, createServerActionInitiationSnapshot, resolveServerActionOperationLane } from "./app-browser-action-result.js";
import { chunksToReadableStream, createProgressiveRscStream, getVinextBrowserGlobal } from "./app-browser-stream.js";
import { createMountedLayoutsHeader, holdsSkippedLayouts } from "./app-mounted-layouts.js";
import { COMMITTED_CACHE_APP_NAVIGATION_PAYLOAD_ORIGIN, FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN, VISITED_CACHE_APP_NAVIGATION_PAYLOAD_ORIGIN, isCacheRestorableAppPayloadMetadata, isCompleteAppPayloadMetadata, resolveInterceptionContextFromPreviousNextUrl } from "./app-browser-state.js";
import { clearHardNavigationLoopGuard, createAppBrowserNavigationController, createBasePathStrippedPathAndSearch, navigateDocumentDirectly } from "./app-browser-navigation-controller.js";
import { createAppRouteTree } from "./app-route-tree.js";
import { shouldRecoverSamePathSearchCommitOnResponseCompletion } from "./app-browser-navigation-response.js";
import { createSupplementalRefreshCoordinator, mergeRefreshedParallelSlot, requireCompleteSupplementalRefresh, resolvePersistedRefreshInterceptions, resolvePersistedSourcePageRefreshes, resolveServerActionSupplementalRefresh, resolveSupplementalRefreshes } from "./app-browser-supplemental-refresh.js";
import { createAppBrowserNavigationAbortCoordinator } from "./app-browser-navigation-abort.js";
import { consumeInitialFormState, createVinextHydrateRootOptions, hydrateRootInTransition, resolveFetchedHydrationLocation } from "./app-browser-hydration.js";
import { AppBrowserHistoryController } from "./app-browser-history-controller.js";
import { createVisitedResponseCacheEntry, deleteAllVisitedResponseCacheEntries, deleteVisitedResponseCacheEntry, findVisitedResponseCacheEntry, findVisitedResponseForFullPrefetch, hasNavigationResponseHistoryLifetime, isVisitedResponseCacheEntryFresh, revokeHistoryRestoreNavigationReuse } from "./app-visited-response-cache.js";
import { createPopstateRestoreHandler, restoreSynchronousPopstateScrollPosition, shouldCommitPopstateUrlWithoutNavigation } from "./app-browser-popstate.js";
import { createDevOnCaughtError, createOnUncaughtError, createProdOnCaughtError, createProdOnRecoverableError } from "./app-browser-error.js";
import { createHydrationCachePublication } from "./app-hydration-cache-publication.js";
import { peekSettledPrefetchResponseForNavigation, prepareConsumedPrefetchResponseForPublication, preserveCommittedPrefetchExpiry, resolvePrefetchNavigationResponseUrl } from "./app-browser-prefetch-response.js";
import { canCommitOptimisticRouteTemplate, createOptimisticRouteTemplate, createOptimisticRouteTemplateStore, getOptimisticPrefetchSourceKey, getOptimisticRouteTemplateKey, keepOptimisticStreamingMetadata, resolveOptimisticNavigationParamsForHref, resolveOptimisticNavigationPayload } from "./app-optimistic-routing.js";
import { removeStylesheetLinksCoveredByInlineCss } from "./app-inline-css-client.js";
import { Fragment, createElement, startTransition, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { createFromFetch, createFromReadableStream, setServerCallback } from "@vitejs/plugin-rsc/browser";
import { hasServerActions, loadServerActionClient } from "virtual:vinext-app-capabilities";
//#region src/server/app-browser-entry.ts
const HAS_CLIENT_REWRITES = process.env.__VINEXT_HAS_CLIENT_REWRITES !== "false";
function toActionType(kind) {
	return kind === "traverse" ? "traverse" : "navigate";
}
function toOperationLane(kind) {
	switch (kind) {
		case "navigate": return "navigation";
		case "refresh": return "refresh";
		case "traverse": return "traverse";
		default: throw new Error("[vinext] Unknown navigation kind: " + String(kind));
	}
}
const MAX_VISITED_RESPONSE_CACHE_SIZE = 50;
const IS_STATIC_EXPORT = process.env.NODE_ENV === "production" && process.env.__NEXT_CONFIG_OUTPUT === "export";
let clientDeploymentVersion = null;
let clientRscCompatibilityId = IS_STATIC_EXPORT ? null : "vinext:missing";
/**
* Decoding a payload loads the chunks its client references name, so a
* payload this page can't navigate to is only decoded by the navigation that
* hard-navigates. Otherwise a prefetch after a deploy would load the new
* deployment's code and stylesheets into this page.
*/
function isRscResponseCompatible(compatibilityIdHeader) {
	return isRscCompatibilityIdCompatible(compatibilityIdHeader, clientRscCompatibilityId);
}
function setClientRscCompatibilityId(compatibilityId) {
	if (IS_STATIC_EXPORT || !compatibilityId) return;
	clientRscCompatibilityId = compatibilityId;
}
const optimisticRouteTemplates = createOptimisticRouteTemplateStore();
function claimInitialAppRouterBootstrap() {
	if (window.__VINEXT_RSC_ROOT__ || window.__VINEXT_RSC_BOOTSTRAP_STATE__) return false;
	window.__VINEXT_RSC_BOOTSTRAP_STATE__ = "starting";
	return true;
}
function markInitialAppRouterBootstrapHydrated() {
	window.__VINEXT_RSC_BOOTSTRAP_STATE__ = "hydrated";
}
registerNavigationRuntimeFunctions({ loadRouteManifest: createNavigationRuntimeRouteManifestLoader(() => import("virtual:vinext-app-route-manifest")) });
function getBrowserRouteManifest() {
	return getNavigationRuntime()?.bootstrap.routeManifest ?? null;
}
function resolveStaticExportRouteParams(href) {
	const routeManifest = getBrowserRouteManifest();
	if (routeManifest === null) return {};
	return resolveOptimisticNavigationParamsForHref({
		basePath: __basePath,
		href,
		routeManifest
	}) ?? {};
}
function isStaticExportPayloadDeploymentCompatible(elements) {
	if (!IS_STATIC_EXPORT) return true;
	const deploymentVersion = AppElementsWire.readMetadata(elements).artifactCompatibility.deploymentVersion;
	return clientDeploymentVersion !== null && deploymentVersion === clientDeploymentVersion;
}
const historyController = new AppBrowserHistoryController({
	initialHistoryState: window.history.state,
	maxHistoryStateSnapshots: 50,
	readHistoryState: () => window.history.state,
	readCurrentHref: () => window.location.href,
	pushHistoryState: (state, href, land) => pushHistoryStateWithoutNotify(state, "", href, land),
	replaceHistoryState: (state, href, land) => replaceHistoryStateWithoutNotify(state, "", href, land),
	readVisibleNavigationMetadata: () => {
		if (!hasBrowserRouterState()) return null;
		const routerState = getBrowserRouterState();
		return {
			activeRoutePaths: resolveActiveRoutePaths(routerState.slotBindings),
			bfcacheIds: routerState.bfcacheIds,
			previousNextUrl: routerState.previousNextUrl
		};
	}
});
const browserNavigationController = createAppBrowserNavigationController({
	basePath: __basePath,
	getRouteManifest: getBrowserRouteManifest,
	loadRouteManifest: loadNavigationRuntimeRouteManifest,
	navigateDocument: (href, mode) => {
		if (mpaNavigationTree) {
			mpaNavigationTree.enter(href, mode === "replace" ? "replace" : "push");
			return;
		}
		navigateDocumentDirectly(href, mode);
	},
	syncHistoryStatePreviousNextUrl: (previousNextUrl, bfcacheIds) => historyController.syncCurrentHistoryStatePreviousNextUrl(previousNextUrl, bfcacheIds)
});
const discardedServerActionRefreshScheduler = hasServerActions ? createDiscardedServerActionRefreshScheduler({ runRefresh() {
	clearClientNavigationCaches();
	getNavigationRuntime()?.functions.navigate?.(window.location.href, 0, "refresh", void 0, void 0, true);
} }) : {
	markNavigationSettled() {},
	markNavigationStart() {},
	schedule() {}
};
const serverActionSupplementalRefreshCoordinator = createSupplementalRefreshCoordinator();
const NavigationCommitSignal = browserNavigationController.NavigationCommitSignal;
const NavigationHistoryCommit = browserNavigationController.NavigationHistoryCommit;
const ACTION_HTTP_FALLBACK_ROBOTS_META_ATTR = "data-vinext-action-http-fallback";
function syncServerActionHttpFallbackHead(status) {
	document.head.querySelectorAll(`meta[${ACTION_HTTP_FALLBACK_ROBOTS_META_ATTR}="robots"]`).forEach((node) => node.remove());
	if (status !== 404) return;
	const robots = document.createElement("meta");
	robots.name = "robots";
	robots.content = "noindex";
	robots.setAttribute(ACTION_HTTP_FALLBACK_ROBOTS_META_ATTR, "robots");
	document.head.appendChild(robots);
}
const BfcacheIdMapContext = getBfcacheIdMapContext();
function parseEncodedJsonHeader(value) {
	if (!value) return null;
	try {
		return JSON.parse(decodeURIComponent(value));
	} catch {
		return null;
	}
}
function isRouterStatePromise(value) {
	return value instanceof Promise;
}
let latestClientParams = {};
const visitedResponseCache = /* @__PURE__ */ new Map();
let clientNavigationCacheGeneration = 0;
let browserRouterStateHasEverCommitted = false;
let initialPrefetchRouterState = null;
const mpaNavigationScheduler = new AppBrowserMpaNavigationScheduler();
const unresolvedMpaNavigation = new Promise(() => {});
let mpaNavigationTree = null;
let mpaNavigationRestore = null;
function waitForMpaNavigationRestore() {
	if (!mpaNavigationRestore) {
		let resolve = () => {};
		mpaNavigationRestore = {
			promise: new Promise((resolvePromise) => {
				resolve = resolvePromise;
			}),
			resolve
		};
	}
	return mpaNavigationRestore.promise;
}
const RSC_HMR_SETTLE_DELAY_MS = 150;
const DEFAULT_GLOBAL_ERROR_COMPONENT = DefaultGlobalError;
let latestRscHmrUpdateId = 0;
let synchronousPopstateScrollRestoreNavigationId = null;
let pendingHistoryRestoreCommit = null;
function flushPendingHistoryRestoreCommit() {
	const commit = pendingHistoryRestoreCommit;
	pendingHistoryRestoreCommit = null;
	commit?.();
}
function waitForRscHmrSettle(delayMs = RSC_HMR_SETTLE_DELAY_MS) {
	return new Promise((resolve) => {
		window.setTimeout(resolve, delayMs);
	});
}
function restoreHistoryStateSnapshot(historyState, navId, onApprovedBeforeCommit, restoreCopiedExternalHistoryEntry = false) {
	let restored = false;
	flushSync(() => {
		restored = historyController.restoreHistorySnapshot({
			historyState,
			preferExternalSnapshot: restoreCopiedExternalHistoryEntry,
			stageClientParams,
			approveVisibleRestore: ({ state, beforeCommit }) => browserNavigationController.restoreHistorySnapshotVisibleState({
				restoreCopiedExternalHistoryEntry,
				beforeCommit: () => {
					onApprovedBeforeCommit?.();
					beforeCommit();
					if (!restoreCopiedExternalHistoryEntry) {
						activateNavigationSnapshot();
						pendingHistoryRestoreCommit = () => commitClientNavigationState(navId);
					}
				},
				navId,
				state,
				targetHref: window.location.href
			})
		});
	});
	if (!restored) return false;
	clientNavigationCacheGeneration += 1;
	revokeHistoryRestoreNavigationReuse(visitedResponseCache);
	disableNavigationResponsePrefetchCacheReuse();
	if (restoreCopiedExternalHistoryEntry) commitClientNavigationState(navId, { releaseSnapshot: false });
	else flushPendingHistoryRestoreCommit();
	return true;
}
function getBrowserRouterState() {
	return browserNavigationController.getBrowserRouterState();
}
function hasBrowserRouterState() {
	return browserNavigationController.hasBrowserRouterState();
}
function waitForBrowserRouterStateReady() {
	return browserNavigationController.waitForBrowserRouterStateReady();
}
function beginPendingBrowserRouterState() {
	return browserNavigationController.beginPendingBrowserRouterState();
}
function applyClientParams(params) {
	latestClientParams = params;
	setClientParams(params);
}
function stageClientParams(params) {
	latestClientParams = params;
	replaceClientParamsWithoutNotify(params);
}
function clearVisitedResponseCache() {
	visitedResponseCache.clear();
	invalidateVisitedResponsePrefetches();
}
function clearPrefetchState(options) {
	invalidatePrefetchCache(options);
	optimisticRouteTemplates.clear();
}
function clearClientNavigationCaches(options) {
	clientNavigationCacheGeneration += 1;
	clearVisitedResponseCache();
	clearPrefetchState(options);
	historyController.invalidateRestorableClientState();
}
function clearDynamicClientNavigationCaches() {
	clientNavigationCacheGeneration += 1;
	clearVisitedResponseCache();
	invalidateDynamicPrefetchCache();
	optimisticRouteTemplates.clear();
	historyController.invalidateRestorableClientState();
}
async function fetchPersistedInterceptedSlotRefresh(options) {
	const headers = createRscRequestHeaders({
		interceptionContext: options.interceptionContext,
		interceptionId: options.interceptionId,
		mountedSlotsHeader: options.mountedSlotsHeader
	});
	return decodeSupplementalRefresh(await fetch(await createRscRequestUrl(options.targetPathname, headers), {
		credentials: "include",
		headers,
		signal: options.signal
	}), options.targetPathname);
}
async function fetchPersistedSourcePageRefresh(options) {
	const headers = createRscRequestHeaders({ mountedSlotsHeader: options.mountedSlotsHeader });
	return decodeSupplementalRefresh(await fetch(await createRscRequestUrl(options.targetPathname, headers), {
		credentials: "include",
		headers,
		signal: options.signal
	}), options.targetPathname);
}
/**
* Decode a kept branch a refresh fetched from its own URL. Its client pages
* read the query the server rendered it with, not the navigation's.
*/
async function decodeSupplementalRefresh(response, targetPathname) {
	if (!isRscResponseCompatible(response.headers.get("X-Vinext-RSC-Compatibility-Id"))) {
		response.body?.cancel().catch(() => {});
		throw new Error("[vinext] Refreshed another deployment's payload");
	}
	const elements = await decodeAppElementsPromise(createFromFetch(Promise.resolve(response)));
	const renderedPathAndSearch = parseRenderedPathAndSearchHeader(response.headers.get(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER));
	setAppElementsRenderedSearch(elements, new URL(renderedPathAndSearch ?? targetPathname, window.location.origin).search);
	return elements;
}
function isSettledPrefetchCacheEntry(entry) {
	return entry.outcome === "cache-seeded" && entry.pending === void 0 && entry.snapshot !== void 0;
}
async function learnOptimisticRouteTemplateFromPrefetch(options) {
	const source = AppElementsWire.decodeCacheKey(options.cacheKey);
	if (source.interceptionContext !== options.interceptionContext) return null;
	if (resolvePrefetchCacheEntryMountedSlotsHeader(options.entry) !== options.mountedSlotsHeader) return null;
	if (options.interceptionContext !== null) return null;
	if (!isRscResponseCompatible(options.entry.snapshot.compatibilityIdHeader)) return null;
	const elements = await decodeAppElementsPromise(createFromFetch(Promise.resolve(restoreRscResponse(options.entry.snapshot))));
	const template = createOptimisticRouteTemplate({
		allowLoadingShell: options.entry.optimisticRouteShell === true,
		basePath: __basePath,
		elements,
		href: options.entry.snapshot.url || source.rscUrl,
		interceptionContext: options.interceptionContext,
		mountedSlotsHeader: options.mountedSlotsHeader,
		routeManifest: options.routeManifest
	});
	if (template === null) return null;
	return {
		key: getOptimisticRouteTemplateKey({
			interceptionContext: options.interceptionContext,
			mountedSlotsHeader: options.mountedSlotsHeader,
			routeId: template.routeId
		}),
		template
	};
}
async function learnOptimisticRouteTemplatesFromPrefetchCache(options) {
	const { routeManifest } = options;
	if (routeManifest === null) return;
	const learning = optimisticRouteTemplates.pendingLearning();
	for (const [cacheKey, entry] of getPrefetchCache()) {
		const sourceKey = getOptimisticPrefetchSourceKey({
			cacheKey,
			interceptionContext: options.interceptionContext,
			mountedSlotsHeader: options.mountedSlotsHeader
		});
		if (optimisticRouteTemplates.hasSource(sourceKey)) continue;
		if (!isSettledPrefetchCacheEntry(entry)) continue;
		if (entry.prefetchKind === "route-tree") continue;
		learning.push(optimisticRouteTemplates.learn(sourceKey, () => learnOptimisticRouteTemplateFromPrefetch({
			cacheKey,
			entry,
			interceptionContext: options.interceptionContext,
			mountedSlotsHeader: options.mountedSlotsHeader,
			routeManifest
		})));
	}
	if (learning.length === 0) return;
	await Promise.allSettled(learning);
}
function createActionInitiationSnapshot() {
	const routerState = getBrowserRouterState();
	return createServerActionInitiationSnapshot({
		href: window.location.href,
		navigationId: browserNavigationController.getActiveNavigationId(),
		routerState
	});
}
function createNavigationCommitEffect(options) {
	const { activeRoutePaths, bfcacheIds, href, historyUpdateMode, navId, params, previousNextUrl, targetHistoryIndex } = options;
	let wroteHistory = false;
	return {
		writeHistory({ keepCurrentUrl }) {
			if (!browserNavigationController.isCurrentNavigation(navId)) return;
			historyController.commitNavigationHistory({
				activeRoutePaths,
				bfcacheIds,
				href,
				historyUpdateMode: keepCurrentUrl ? void 0 : historyUpdateMode,
				previousNextUrl,
				stageClientParams: () => stageClientParams(params),
				targetHistoryIndex
			});
			wroteHistory = true;
		},
		publish({ releaseSnapshot }) {
			if (!wroteHistory) {
				commitClientNavigationState(void 0, { releaseSnapshot });
				return;
			}
			clearAppNavigationFailureTarget(href);
			commitClientNavigationState(navId, { releaseSnapshot });
		}
	};
}
async function renderNavigationPayload(options) {
	syncServerActionHttpFallbackHead(null);
	return browserNavigationController.renderNavigationPayload({
		actionType: options.actionType ?? "navigate",
		createNavigationCommitEffect,
		historyUpdateMode: options.historyUpdateMode,
		navigationCommitKind: options.navigationCommitKind,
		navigationInitiationState: options.navigationInitiationState,
		navigationResponseCompletion: options.navigationResponseCompletion,
		navigationSnapshot: options.navigationSnapshot,
		navId: options.navId,
		nextElements: options.payload,
		onCommittedState: options.onCommittedState,
		operationLane: options.operationLane ?? "navigation",
		params: options.params,
		payloadOrigin: options.payloadOrigin,
		pendingRouterState: options.pendingRouterState,
		previousNextUrl: options.previousNextUrl,
		restoredBfcacheIds: options.restoredBfcacheIds ?? null,
		reuseCurrentBfcacheIds: options.reuseCurrentBfcacheIds ?? true,
		scrollIntent: options.scrollIntent ?? null,
		targetHistoryIndex: options.traversalIntent?.targetHistoryIndex,
		targetHref: options.targetHref,
		visibleCommitMode: options.visibleCommitMode ?? "transition"
	});
}
async function commitSameUrlNavigatePayload(nextElements, actionInitiation, returnValue, revalidation = "none", renderedPathAndSearch = null) {
	let shouldRetrySupplementalRefresh = false;
	let supplementalHandle = null;
	let routeManifestLoaded = true;
	if (revalidation !== "none") {
		const routeManifestLoad = loadNavigationRuntimeRouteManifest();
		if (routeManifestLoad !== null) routeManifestLoaded = await routeManifestLoad;
		if (!routeManifestLoaded && browserNavigationController.isCurrentNavigation(actionInitiation.navigationId)) {
			browserNavigationController.performHardNavigation(actionInitiation.href);
			return;
		}
	}
	if (revalidation !== "none" && routeManifestLoaded) {
		const refreshUrl = new URL(actionInitiation.href);
		const requestInterceptionContext = resolveInterceptionContextFromPreviousNextUrl(actionInitiation.routerState.previousNextUrl, __basePath);
		const persistedInterceptions = resolvePersistedRefreshInterceptions({
			basePath: __basePath,
			refreshUrl,
			requestInterceptionContext,
			routeManifest: getBrowserRouteManifest(),
			state: actionInitiation.routerState
		});
		const sourcePageRefreshes = resolvePersistedSourcePageRefreshes({
			basePath: __basePath,
			refreshUrl,
			state: actionInitiation.routerState
		}).filter((sourcePathname) => !persistedInterceptions.some((interception) => interception.targetPathname === sourcePathname));
		if (persistedInterceptions.length > 0 || sourcePageRefreshes.length > 0) {
			supplementalHandle = serverActionSupplementalRefreshCoordinator.begin({
				activeNavigationId: browserNavigationController.getActiveNavigationId(),
				startedNavigationId: actionInitiation.navigationId
			});
			const mountedSlotsHeader = getMountedSlotIdsHeader(actionInitiation.routerState.elements);
			const supplemental = persistedInterceptions.map((interception) => (signal) => fetchPersistedInterceptedSlotRefresh({
				interceptionContext: interception.interceptionContext,
				interceptionId: interception.interception.id,
				mountedSlotsHeader,
				signal,
				targetPathname: interception.targetPathname
			}));
			for (const sourcePageRefresh of sourcePageRefreshes) supplemental.push((signal) => fetchPersistedSourcePageRefresh({
				mountedSlotsHeader,
				signal,
				targetPathname: sourcePageRefresh
			}));
			nextElements = resolveSupplementalRefreshes({
				merge: mergeRefreshedParallelSlot,
				primary: nextElements,
				signal: supplementalHandle.signal,
				supplemental
			}).then((result) => {
				const resolution = resolveServerActionSupplementalRefresh(result, actionInitiation.routerState.elements);
				shouldRetrySupplementalRefresh ||= resolution.retry;
				return resolution.value;
			});
		}
	}
	const navigationSnapshot = renderedPathAndSearch === null ? withRenderedSearchOf(createClientNavigationRenderSnapshot(actionInitiation.href, actionInitiation.routerState.navigationSnapshot.params), actionInitiation.routerState.navigationSnapshot) : createClientNavigationRenderSnapshot(actionInitiation.href, actionInitiation.routerState.navigationSnapshot.params, renderedPathAndSearch);
	try {
		const result = await browserNavigationController.commitSameUrlNavigatePayload(nextElements, navigationSnapshot, returnValue, actionInitiation.routerState, {
			onDiscardedRevalidation() {
				discardedServerActionRefreshScheduler.schedule();
			},
			revalidation,
			startedNavigationId: actionInitiation.navigationId,
			targetHref: actionInitiation.href
		});
		if (shouldRetrySupplementalRefresh) discardedServerActionRefreshScheduler.schedule();
		return result;
	} finally {
		supplementalHandle?.finish();
	}
}
function evictVisitedResponseCacheIfNeeded() {
	while (visitedResponseCache.size >= MAX_VISITED_RESPONSE_CACHE_SIZE) {
		const oldest = visitedResponseCache.keys().next().value;
		if (oldest === void 0) return;
		visitedResponseCache.delete(oldest);
	}
}
function readVisitedResponseCacheCandidate(rscUrl, interceptionContext, mountedSlotsHeader, navigationKind) {
	const cacheKey = AppElementsWire.encodeCacheKey(rscUrl, interceptionContext);
	const match = findVisitedResponseCacheEntry(visitedResponseCache, rscUrl, interceptionContext);
	if (!match || match.entry.navigationReuseRevoked) return {
		cacheKey,
		entry: null,
		facts: {
			candidate: "missing",
			navigationKind
		}
	};
	return {
		cacheKey: match.cacheKey,
		entry: match.entry,
		facts: {
			candidate: "present",
			fresh: isVisitedResponseCacheEntryFresh(match.entry, {
				navigationKind,
				now: Date.now()
			}),
			mountedSlotsMatch: match.entry.elements !== void 0 || match.entry.mountedSlotsHeader === mountedSlotsHeader,
			navigationKind
		}
	};
}
function applyVisitedResponseCacheCandidateDecision(candidate, decision) {
	if (candidate.entry === null) return null;
	if (decision.kind === "reuse") {
		visitedResponseCache.delete(candidate.cacheKey);
		visitedResponseCache.set(candidate.cacheKey, candidate.entry);
		return candidate.entry;
	}
	visitedResponseCache.delete(candidate.cacheKey);
	return null;
}
function deleteVisitedResponse(rscUrl, interceptionContext) {
	deleteVisitedResponseCacheEntry(visitedResponseCache, rscUrl, interceptionContext);
}
function storeVisitedResponseSnapshot(rscUrl, interceptionContext, snapshot, params, prefetchFallbackTtlMs = DYNAMIC_NAVIGATION_CACHE_TTL, requestMountedSlotsHeader = snapshot.mountedSlotsHeader ?? null, elements, seedPrefetchCache = true, prefetchSnapshot = snapshot, reuseAfterHistoryRestore = false, fromHydration = false) {
	const cacheKey = AppElementsWire.encodeCacheKey(rscUrl, interceptionContext);
	deleteAllVisitedResponseCacheEntries(visitedResponseCache, rscUrl, interceptionContext);
	evictVisitedResponseCacheIfNeeded();
	const entry = createVisitedResponseCacheEntry({
		fallbackTtlMs: prefetchFallbackTtlMs,
		elements,
		fromHydration,
		now: Date.now(),
		mountedSlotsHeader: requestMountedSlotsHeader,
		params,
		response: snapshot,
		reuseAfterHistoryRestore
	});
	visitedResponseCache.set(cacheKey, entry);
	if (seedPrefetchCache) seedPrefetchResponseSnapshot(rscUrl, prefetchSnapshot, interceptionContext, requestMountedSlotsHeader, prefetchFallbackTtlMs, reuseAfterHistoryRestore);
	return () => {
		if (visitedResponseCache.get(cacheKey) === entry) visitedResponseCache.delete(cacheKey);
		if (seedPrefetchCache) deletePrefetchResponseSnapshot(rscUrl, prefetchSnapshot, interceptionContext);
	};
}
function clientNavigationSnapshotHref(snapshot) {
	return `${window.location.origin}${createSnapshotPathAndSearch(snapshot)}`;
}
function getCurrentMatchedRoutePathname() {
	const routeKey = AppElementsWire.parseElementKey(getBrowserRouterState().routeId);
	return routeKey?.kind === "route" ? routeKey.path : null;
}
function getRequestState(navigationKind, targetPathname, previousNextUrlOverride, traverseHistoryState) {
	if (previousNextUrlOverride !== void 0) return {
		interceptionContext: resolveInterceptionContextFromPreviousNextUrl(previousNextUrlOverride, __basePath),
		previousNextUrl: previousNextUrlOverride
	};
	switch (navigationKind) {
		case "navigate": {
			const currentPreviousNextUrl = getBrowserRouterState().previousNextUrl;
			if (currentPreviousNextUrl !== null) return {
				interceptionContext: resolveInterceptionContextFromPreviousNextUrl(currentPreviousNextUrl, __basePath),
				previousNextUrl: currentPreviousNextUrl
			};
			const manifestInterceptionContext = resolveManifestNavigationInterceptionContext({
				basePath: __basePath,
				currentPathname: window.location.pathname,
				routeManifest: getBrowserRouteManifest(),
				targetPathname
			});
			if (manifestInterceptionContext !== null) return {
				interceptionContext: manifestInterceptionContext,
				previousNextUrl: window.location.pathname + window.location.search
			};
			const middlewareRewriteInterceptionContext = resolveMiddlewareRewriteNavigationInterceptionContext({
				basePath: __basePath,
				currentMatchedPathname: getCurrentMatchedRoutePathname(),
				currentPathname: window.location.pathname,
				routeManifest: getBrowserRouteManifest(),
				targetPathname
			});
			if (middlewareRewriteInterceptionContext !== null) return {
				interceptionContext: middlewareRewriteInterceptionContext,
				previousNextUrl: window.location.pathname + window.location.search
			};
			return {
				interceptionContext: null,
				previousNextUrl: null
			};
		}
		case "traverse": {
			const previousNextUrl = readHistoryStatePreviousNextUrl(traverseHistoryState ?? window.history.state);
			return {
				interceptionContext: resolveInterceptionContextFromPreviousNextUrl(previousNextUrl, __basePath),
				previousNextUrl
			};
		}
		case "refresh": {
			const currentPreviousNextUrl = getBrowserRouterState().previousNextUrl;
			return {
				interceptionContext: resolveInterceptionContextFromPreviousNextUrl(currentPreviousNextUrl, __basePath),
				previousNextUrl: currentPreviousNextUrl
			};
		}
		default: throw new Error("[vinext] Unknown navigation kind: " + String(navigationKind));
	}
}
function handleDevRecoveryBoundaryCatch(resetKey) {
	browserNavigationController.drainPrePaintEffects(resetKey);
}
function isMpaNavigationState(value) {
	return value !== null && typeof value === "object" && "kind" in value && value.kind === "mpa-navigation";
}
function performMpaNavigation(href, historyUpdateMode) {
	mpaNavigationScheduler.navigate(window, href, historyUpdateMode);
}
function AppRouterRedirectBridge({ children }) {
	const router = useRouter();
	useEffect(() => {
		const handleUnhandledRedirect = (event) => {
			const error = "reason" in event ? event.reason : event.error;
			if (!isRedirectError(error)) return;
			if ("handled" in error && error.handled === true) {
				event.preventDefault();
				return;
			}
			const result = decodeRedirectError(error.digest);
			if (!result) return;
			event.preventDefault();
			startTransition(() => {
				if (result.type === "push") router.push(result.url);
				else router.replace(result.url);
			});
		};
		window.addEventListener("error", handleUnhandledRedirect);
		window.addEventListener("unhandledrejection", handleUnhandledRedirect);
		return () => {
			window.removeEventListener("error", handleUnhandledRedirect);
			window.removeEventListener("unhandledrejection", handleUnhandledRedirect);
		};
	}, [router]);
	return children ?? null;
}
function decodeAppElementsPromise(payload) {
	return Promise.resolve(payload).then((elements) => AppElementsWire.decode(elements));
}
function BrowserRoot({ hydrationCachePublication, initialElements, initialNavigationSnapshot }) {
	const resolvedElements = use(initialElements);
	const initialMetadata = AppElementsWire.readMetadata(resolvedElements);
	const [treeStateValue, setTreeStateValue] = useState(() => ({
		activeOperation: null,
		bfcacheIds: createInitialBfcacheIdMap(resolvedElements),
		elements: resolvedElements,
		interception: initialMetadata.interception,
		interceptionContext: initialMetadata.interceptionContext,
		layoutIds: initialMetadata.layoutIds,
		navigationSnapshot: initialNavigationSnapshot,
		previousNextUrl: null,
		renderId: 0,
		rootLayoutTreePath: initialMetadata.rootLayoutTreePath,
		routeId: initialMetadata.routeId,
		slotBindings: initialMetadata.slotBindings,
		visibleCommitVersion: 0
	}));
	if (isMpaNavigationState(treeStateValue)) {
		performMpaNavigation(treeStateValue.href, treeStateValue.historyUpdateMode);
		throw unresolvedMpaNavigation;
	}
	const treeState = isRouterStatePromise(treeStateValue) ? use(treeStateValue) : treeStateValue;
	const stateRef = useRef(treeState);
	stateRef.current = treeState;
	const committedStateRef = useRef(treeState);
	useLayoutEffect(() => {
		committedStateRef.current = treeState;
	}, [treeState]);
	useLayoutEffect(() => {
		const setAppRouterStateValue = (value) => {
			setTreeStateValue(value);
		};
		const detach = browserNavigationController.attachBrowserRouterState(setAppRouterStateValue, stateRef);
		const setMpaNavigationState = (href, historyUpdateMode) => {
			startTransition(() => {
				setTreeStateValue({
					href,
					historyUpdateMode,
					kind: "mpa-navigation"
				});
			});
		};
		const currentMpaNavigationTree = {
			enter: setMpaNavigationState,
			restore() {
				setTreeStateValue((current) => isMpaNavigationState(current) ? committedStateRef.current : current);
			}
		};
		mpaNavigationTree = currentMpaNavigationTree;
		registerNavigationRuntimeFunctions({ navigateExternal: (href, historyUpdateMode) => {
			setMpaNavigationState(href, historyUpdateMode);
			return waitForMpaNavigationRestore();
		} });
		browserRouterStateHasEverCommitted = true;
		hydrationCachePublication.commit();
		return () => {
			hydrationCachePublication.invalidate();
			if (mpaNavigationTree === currentMpaNavigationTree) mpaNavigationTree = null;
			registerNavigationRuntimeFunctions({ navigateExternal: void 0 });
			detach();
			setMountedSlotsHeader(null);
		};
	}, [hydrationCachePublication, setTreeStateValue]);
	useEffect(() => {
		hydrationCachePublication.complete();
		const hydratedAt = performance.now();
		window.__VINEXT_HYDRATED_AT = hydratedAt;
		window.__NEXT_HYDRATED = true;
		window.__NEXT_HYDRATED_AT = hydratedAt;
		window.__NEXT_HYDRATED_CB?.();
	}, [hydrationCachePublication]);
	useLayoutEffect(() => {
		historyController.rememberHistoryStateSnapshot(treeState);
	}, [treeState]);
	useEffect(() => {
		setWindowNextInternalSourcePage(AppElementsWire.readMetadata(treeState.elements).sourcePage);
	}, [treeState.elements]);
	useLayoutEffect(() => {
		const previousMountedSlotsHeader = getMountedSlotsHeader();
		const nextMountedSlotsHeader = getMountedSlotIdsHeader(stateRef.current.elements);
		setMountedSlotsHeader(nextMountedSlotsHeader);
		removeStylesheetLinksCoveredByInlineCss();
		if (previousMountedSlotsHeader === nextMountedSlotsHeader) return;
		const pingTimer = window.setTimeout(() => {
			getNavigationRuntime()?.functions.pingVisibleLinks?.();
		}, 0);
		return () => {
			window.clearTimeout(pingTimer);
		};
	}, [treeState.elements]);
	useLayoutEffect(() => {
		if (treeState.renderId !== 0) return;
		historyController.writeHydratedHistoryMetadata({
			activeRoutePaths: resolveActiveRoutePaths(treeState.slotBindings),
			bfcacheIds: treeState.bfcacheIds,
			previousNextUrl: treeState.previousNextUrl
		});
	}, [
		treeState.bfcacheIds,
		treeState.previousNextUrl,
		treeState.renderId,
		treeState.slotBindings
	]);
	const routeTree = createElement(RedirectBoundary, null, createElement(NavigationCommitSignal, { renderId: treeState.renderId }, createAppRouteTree({
		elements: treeState.elements,
		historyCommit: createElement(NavigationHistoryCommit, { renderId: treeState.renderId }),
		routeId: treeState.routeId
	})));
	const bfcacheSegmentIdentities = useMemo(() => createBfcacheSegmentIdentityMap({ elements: treeState.elements }), [treeState.elements]);
	const identityMapTree = createElement(BfcacheIdentityMapContext.Provider, { value: bfcacheSegmentIdentities }, routeTree);
	const bfcacheTree = BfcacheIdMapContext ? createElement(BfcacheIdMapContext.Provider, { value: treeState.bfcacheIds }, identityMapTree) : identityMapTree;
	const redirectedTree = createElement(AppRouterRedirectBridge, null, bfcacheTree);
	const innerTree = AppRouterContext ? createElement(AppRouterContext.Provider, { value: appRouterInstance }, redirectedTree) : redirectedTree;
	const committedTree = import.meta.env.DEV ? createElement(DevRecoveryBoundary, {
		isImplicitRootErrorBoundary: true,
		resetKey: treeState.renderId,
		onCatch: handleDevRecoveryBoundaryCatch
	}, innerTree) : innerTree;
	const scrollScopedTree = createElement(AppRouterScrollCommitProvider, { commitId: treeState.renderId }, committedTree);
	const rootErrorTree = createElement(GlobalErrorBoundary, {
		fallback: DEFAULT_GLOBAL_ERROR_COMPONENT,
		children: scrollScopedTree
	});
	const ClientNavigationRenderContext = getClientNavigationRenderContext();
	if (!ClientNavigationRenderContext) return rootErrorTree;
	return createElement(ClientNavigationRenderContext.Provider, { value: treeState.navigationSnapshot }, rootErrorTree);
}
function restoreHydrationNavigationContext(pathname, searchParams, params) {
	setNavigationContext({
		pathname,
		searchParams: new URLSearchParams(searchParams),
		params
	});
}
function restoreEmbeddedHydrationNavigationContext(pathname, searchParams, params, searchParamsFromBrowser) {
	restoreHydrationNavigationContext(pathname, searchParamsFromBrowser ? window.location.search : searchParams, params);
}
/**
* The path and query SSR rendered, from the navigation payload the document
* embeds: the effective query, which a rewrite may have changed, or the
* browser URL's when a stored document leaves the query out.
*/
function getHydrationRenderedPathAndSearch() {
	const context = getNavigationContext();
	if (!context) return null;
	const search = context.searchParams.toString();
	return search ? `${context.pathname}?${search}` : context.pathname;
}
/**
* A render that turns dynamic after the head sends its client pages' query
* later in the document (see `app-ssr-entry.ts`), possibly after bootstrap, so
* the hydration snapshot reads it when a client page first renders.
*/
function withLateRenderedSearch(snapshot, rsc) {
	if (!rsc) return snapshot;
	const headRenderedSearch = snapshot.renderedSearch;
	return Object.defineProperty(snapshot, "renderedSearch", {
		configurable: true,
		enumerable: true,
		get: () => rsc.renderedSearch ?? headRenderedSearch
	});
}
/** Carry the rendered query over to a snapshot of the same URL. */
function withRenderedSearchOf(snapshot, source) {
	return source.renderedSearch === void 0 ? snapshot : {
		...snapshot,
		renderedSearch: source.renderedSearch
	};
}
function restorePopstateScrollPosition(state, options) {
	const shouldContinue = options?.shouldContinue ?? (() => true);
	if (!shouldContinue()) return;
	if (!(state && typeof state === "object" && "__vinext_scrollY" in state)) {
		if (window.location.hash) scrollToHashTargetOnNextFrame(window.location.hash);
		return;
	}
	const y = Number(state.__vinext_scrollY);
	const x = "__vinext_scrollX" in state ? Number(state.__vinext_scrollX) : 0;
	retryScrollTo(x, y, {
		minFrames: 1,
		shouldContinue
	});
}
function isSameAppRoutePopstateTarget(href) {
	if (!hasBrowserRouterState()) return false;
	const target = new URL(href, window.location.origin);
	const routerState = getBrowserRouterState();
	return createBasePathStrippedPathAndSearch(target, __basePath) === createSnapshotPathAndSearch(routerState.navigationSnapshot);
}
let isPageUnloading = false;
const RSC_RELOAD_KEY = "__vinext_rsc_initial_reload__";
function readReloadFlag() {
	try {
		return sessionStorage.getItem(RSC_RELOAD_KEY);
	} catch {
		return null;
	}
}
function writeReloadFlag(path) {
	try {
		sessionStorage.setItem(RSC_RELOAD_KEY, path);
	} catch {}
}
function clearReloadFlag() {
	try {
		sessionStorage.removeItem(RSC_RELOAD_KEY);
	} catch {}
}
function recoverFromBadInitialRscResponse(reason) {
	const currentPath = window.location.pathname + window.location.search;
	if (readReloadFlag() === currentPath) {
		clearReloadFlag();
		console.error(`[vinext] Initial RSC fetch ${reason} after reload; aborting hydration. Server-rendered HTML remains visible; client components will not hydrate.`);
		return null;
	}
	writeReloadFlag(currentPath);
	if (readReloadFlag() !== currentPath) {
		console.error(`[vinext] Initial RSC fetch ${reason}; sessionStorage unavailable so the reload-loop guard cannot persist — aborting hydration. Server-rendered HTML remains visible; client components will not hydrate.`);
		return null;
	}
	console.warn(`[vinext] Initial RSC fetch ${reason}; reloading once to let the server render the HTML error page`);
	window.location.reload();
	return null;
}
async function readInitialRscStream() {
	const vinext = getVinextBrowserGlobal();
	const runtimeRsc = getNavigationRuntime()?.bootstrap.rsc;
	if (runtimeRsc || vinext.__VINEXT_RSC_CHUNKS__ || vinext.__VINEXT_RSC_DONE__) {
		clearReloadFlag();
		clearHardNavigationLoopGuard();
		if (runtimeRsc) {
			applyRuntimeRscBootstrap(runtimeRsc);
			if (runtimeRsc.done) {
				registerNavigationRuntimeBootstrap({ rsc: void 0 });
				return chunksToReadableStream(runtimeRsc.rsc);
			}
			return createProgressiveRscStream();
		}
		if (vinext.__VINEXT_RSC_PARAMS__) applyClientParams(vinext.__VINEXT_RSC_PARAMS__);
		return createProgressiveRscStream();
	}
	const rscHeaders = createRscRequestHeaders();
	const rscResponse = await fetch(await createRscRequestUrl(window.location.pathname + window.location.search, rscHeaders), {
		credentials: "include",
		headers: rscHeaders
	});
	if (!rscResponse.ok) return recoverFromBadInitialRscResponse(`returned ${rscResponse.status}`);
	const contentType = rscResponse.headers.get("content-type") ?? "";
	if (!contentType.startsWith("text/x-component")) return recoverFromBadInitialRscResponse(`returned non-RSC content-type "${contentType || "(missing)"}"`);
	if (!rscResponse.body) return recoverFromBadInitialRscResponse("returned empty body");
	clearReloadFlag();
	clearHardNavigationLoopGuard();
	setClientRscCompatibilityId(rscResponse.headers.get(VINEXT_RSC_COMPATIBILITY_ID_HEADER));
	const parsedParams = parseEncodedJsonHeader(rscResponse.headers.get(VINEXT_PARAMS_HEADER));
	const params = parsedParams ?? {};
	if (parsedParams) try {
		applyClientParams(parsedParams);
	} catch {}
	const rendered = resolveFetchedHydrationLocation(parseRenderedPathAndSearchHeader(rscResponse.headers.get(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER)), window.location);
	restoreHydrationNavigationContext(rendered.pathname, rendered.search, params);
	return rscResponse.body;
}
function applyRuntimeRscBootstrap(rsc) {
	setClientRscCompatibilityId(rsc.compatibilityId);
	const params = rsc.params ?? {};
	if (rsc.params) applyClientParams(rsc.params);
	if (rsc.nav) restoreEmbeddedHydrationNavigationContext(rsc.nav.pathname, rsc.nav.searchParams, params, rsc.searchParamsFromBrowser === true);
}
function registerServerActionCallback() {
	setServerCallback((id, args) => {
		const releaseCacheInvalidationGuard = historyController.beginCacheInvalidationGuard();
		const actionInitiation = createActionInitiationSnapshot();
		return loadServerActionClient().then(({ invokeClientServerAction }) => invokeClientServerAction(id, args, actionInitiation, {
			basePath: __basePath,
			clearClientNavigationCaches,
			clearDynamicClientNavigationCaches,
			clientRscCompatibilityId,
			commitSameUrlNavigatePayload,
			navigationPlanner,
			performHardNavigation: (url, historyMode) => browserNavigationController.performHardNavigation(url, historyMode),
			renderRedirectPayload(elements, target, actionInitiation, revalidation) {
				if (browserNavigationController.isCurrentNavigation(actionInitiation.navigationId)) getNavigationRuntime()?.functions.notifyLinkNavigationStart?.();
				const hashIdx = target.href.indexOf("#");
				const hash = hashIdx !== -1 ? target.href.slice(hashIdx) : "";
				const actionScrollIntent = beginAppRouterScrollIntent(hash || null);
				if (target.type === "push") saveScrollPosition();
				renderNavigationPayload({
					actionType: target.type === "push" ? "navigate" : "replace",
					historyUpdateMode: target.type === "push" ? "push" : "replace",
					navigationInitiationState: actionInitiation.routerState,
					navigationSnapshot: createClientNavigationRenderSnapshot(target.href, actionInitiation.routerState.navigationSnapshot.params, target.renderedPathAndSearch),
					navId: actionInitiation.navigationId,
					operationLane: resolveServerActionOperationLane(revalidation),
					params: {},
					payload: Promise.resolve(elements),
					payloadOrigin: FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN,
					pendingRouterState: null,
					previousNextUrl: null,
					scrollIntent: actionScrollIntent,
					targetHref: target.href
				}).catch(() => {
					browserNavigationController.performHardNavigation(target.href);
				});
			},
			syncCurrentHistoryState: (previousNextUrl, bfcacheIds) => historyController.syncCurrentHistoryStatePreviousNextUrl(previousNextUrl, bfcacheIds),
			syncServerActionHttpFallbackHead
		})).finally(releaseCacheInvalidationGuard);
	});
}
function ReplayInitialDevServerErrors({ report }) {
	useEffect(report, [report]);
	return null;
}
async function main() {
	if (!claimInitialAppRouterBootstrap()) return;
	loadNavigationRuntimeRouteManifest();
	if (hasServerActions) registerServerActionCallback();
	installAppNavigationFailureListeners();
	if (HAS_CLIENT_REWRITES) await preloadHybridClientRouteOwner();
	let devErrorOverlay = null;
	if (import.meta.env.DEV) {
		devErrorOverlay = await import("../client/dev-error-overlay.js");
		devErrorOverlay.installDevErrorOverlay();
		devErrorOverlay.installViteHmrErrorHandler(import.meta.hot);
		if (document.documentElement.id !== "__next_error__") devErrorOverlay.reportInitialDevServerErrors();
	}
	const initialRscBootstrap = getNavigationRuntime()?.bootstrap.rsc;
	const rscStream = await readInitialRscStream();
	if (rscStream === null) return;
	bootstrapHydration(rscStream, devErrorOverlay, initialRscBootstrap);
}
function bootstrapHydration(rscStream, devErrorOverlay, initialRscBootstrap) {
	const hydrationCachePublication = createHydrationCachePublication();
	const cacheGeneration = clientNavigationCacheGeneration;
	const [reactBranch, cacheBranch] = rscStream.tee();
	const initialNavigationSnapshot = withLateRenderedSearch(createClientNavigationRenderSnapshot(window.location.href, latestClientParams, getHydrationRenderedPathAndSearch()), initialRscBootstrap);
	const initialPathAndSearch = createSnapshotPathAndSearch(initialNavigationSnapshot);
	const root = decodeAppElementsPromise(createFromReadableStream(reactBranch)).then((elements) => {
		if (IS_STATIC_EXPORT) clientDeploymentVersion = AppElementsWire.readMetadata(elements).artifactCompatibility.deploymentVersion;
		bindAppElementsRenderedSearch(elements, initialNavigationSnapshot);
		initialPrefetchRouterState = {
			pathAndSearch: initialPathAndSearch,
			routeId: AppElementsWire.readMetadata(elements).routeId
		};
		return elements;
	});
	const initialParams = initialNavigationSnapshot.params;
	const initialCacheBuffer = new Response(cacheBranch).arrayBuffer();
	Promise.all([root, initialCacheBuffer]).then(async ([elements, buffer]) => {
		if (cacheGeneration !== clientNavigationCacheGeneration) return;
		const metadata = AppElementsWire.readMetadata(elements);
		if (!isCompleteAppPayloadMetadata(metadata)) return;
		const mountedSlotsHeader = getMountedSlotIdsHeader(elements);
		const headers = createRscRequestHeaders({ mountedSlotsHeader });
		const rscUrl = await createRscRequestUrl(initialPathAndSearch, headers);
		if (cacheGeneration !== clientNavigationCacheGeneration) return;
		const snapshot = {
			compatibilityIdHeader: clientRscCompatibilityId,
			buffer,
			contentType: VINEXT_RSC_CONTENT_TYPE,
			...initialRscBootstrap?.dynamicStaleTimeSeconds !== void 0 ? { dynamicStaleTimeSeconds: initialRscBootstrap.dynamicStaleTimeSeconds } : {},
			...initialRscBootstrap?.staleTimeSeconds === void 0 ? {} : { serverStaleTime: {
				kind: "resolved",
				seconds: initialRscBootstrap.staleTimeSeconds
			} },
			mountedSlotsHeader,
			paramsHeader: encodeURIComponent(JSON.stringify(initialParams)),
			renderedPathAndSearch: null,
			url: rscUrl
		};
		const fallbackTtlMs = initialRscBootstrap?.initialCacheKind === "static" ? PREFETCH_CACHE_TTL : DYNAMIC_NAVIGATION_CACHE_TTL;
		hydrationCachePublication.publish(() => {
			if (cacheGeneration !== clientNavigationCacheGeneration) return () => {};
			return storeVisitedResponseSnapshot(rscUrl, metadata.interceptionContext, snapshot, initialParams, fallbackTtlMs, mountedSlotsHeader, elements, false, snapshot, initialRscBootstrap?.initialCacheKind === "static" || metadata.interceptionContext !== null, true);
		});
	}).catch(() => {});
	historyController.writeBootstrapHistoryMetadata();
	const reportUncaughtError = createOnUncaughtError({ coerceToError: import.meta.env.DEV });
	const onUncaughtError = (...args) => {
		hydrationCachePublication.fail();
		reportUncaughtError(...args);
	};
	const onRecoverableError = createProdOnRecoverableError(() => {
		hydrationCachePublication.fail();
	});
	const invalidateOnCaughtError = (handler) => ((...args) => {
		hydrationCachePublication.fail();
		handler(...args);
	});
	const formState = consumeInitialFormState(getVinextBrowserGlobal());
	const hydrateRootOptions = import.meta.env.DEV && devErrorOverlay ? createVinextHydrateRootOptions({
		formState,
		onCaughtError: invalidateOnCaughtError(createDevOnCaughtError(devErrorOverlay.devOnCaughtError, onUncaughtError, devErrorOverlay.reportRootErrorBoundaryCatch)),
		onUncaughtError
	}) : createVinextHydrateRootOptions({
		formState,
		onCaughtError: invalidateOnCaughtError(createProdOnCaughtError(onUncaughtError)),
		onRecoverableError,
		onUncaughtError
	});
	const children = createElement(BrowserRoot, {
		hydrationCachePublication,
		initialElements: root,
		initialNavigationSnapshot
	});
	const errorShellStyles = document.querySelectorAll("style[data-vinext-error-shell-style]");
	if (document.documentElement.id === "__next_error__") {
		const { formState: _inertFormState, ...createRootOptions } = hydrateRootOptions;
		for (const style of errorShellStyles) style.remove();
		startTransition(() => {
			const clientRoot = createRoot(document, createRootOptions);
			clientRoot.render(import.meta.env.DEV && devErrorOverlay ? createElement(Fragment, null, children, createElement(ReplayInitialDevServerErrors, { report: devErrorOverlay.reportInitialDevServerErrors })) : children);
			window.__VINEXT_RSC_ROOT__ = clientRoot;
		});
	} else window.__VINEXT_RSC_ROOT__ = hydrateRootInTransition({
		children,
		container: document,
		hydrateRoot,
		options: hydrateRootOptions,
		startTransition
	});
	markInitialAppRouterBootstrapHydrated();
	const navigationAbortCoordinator = createAppBrowserNavigationAbortCoordinator();
	registerNavigationRuntimeFunctions({
		clearNavigationCaches: clearClientNavigationCaches,
		commitHashNavigation: (href, historyUpdateMode, scroll) => historyController.commitHashOnlyNavigation(href, historyUpdateMode, scroll),
		getPrefetchRouterState: () => {
			if (!browserNavigationController.hasBrowserRouterState()) return initialPrefetchRouterState;
			const state = browserNavigationController.getBrowserRouterState();
			return {
				pathAndSearch: createSnapshotPathAndSearch(state.navigationSnapshot),
				routeId: state.routeId
			};
		},
		navigate: async function navigateRsc(href, redirectDepth = 0, navigationKind = "navigate", historyUpdateMode, previousNextUrlOverride, programmaticTransition = false, traversalIntent, scrollIntent, visibleCommitMode = "transition", initialBypassNavigationCache) {
			serverActionSupplementalRefreshCoordinator.abortAll();
			const navigationAbortHandle = navigationAbortCoordinator.begin();
			let pendingRouterState = null;
			const navId = browserNavigationController.beginNavigation();
			const navigationCacheGeneration = clientNavigationCacheGeneration;
			discardedServerActionRefreshScheduler.markNavigationStart();
			let currentHref = href;
			let currentHistoryMode = historyUpdateMode;
			let currentPrevNextUrl = previousNextUrlOverride;
			let redirectCount = redirectDepth;
			let detachedNavigationCommits = false;
			let optimisticShellElements = null;
			const keepOptimisticShellMetadata = (payload) => {
				const shellElements = optimisticShellElements;
				if (shellElements === null) return payload;
				return payload instanceof Promise ? payload.then((elements) => keepOptimisticStreamingMetadata(elements, shellElements, String(navId))) : keepOptimisticStreamingMetadata(payload, shellElements, String(navId));
			};
			const activeTraversalIntent = navigationKind === "traverse" ? traversalIntent ?? historyController.resolveTraversalIntent(window.history.state) : null;
			let startedHardNavigation = false;
			const performHardNavigationForScrollIntent = (targetHref, mode) => {
				consumeAppRouterScrollIntent(scrollIntent ?? null);
				const didNavigate = browserNavigationController.performHardNavigation(targetHref, mode ?? (currentHistoryMode === "push" ? "assign" : "replace"));
				if (didNavigate) {
					startedHardNavigation = true;
					browserNavigationController.abandonPendingBrowserRouterState(pendingRouterState);
				} else clearAppNavigationFailureTarget(targetHref);
				return didNavigate;
			};
			let restoredBfcacheIds = navigationKind === "traverse" ? historyController.readCurrentBfcacheVersionHistoryIds(activeTraversalIntent?.historyState ?? window.history.state) : null;
			const reuseCurrentBfcacheIds = navigationKind !== "traverse" || !historyController.isCacheInvalidationGuarded() && historyController.isCurrentBfcacheVersion(activeTraversalIntent?.historyState ?? window.history.state);
			const releaseNavigationInFlight = trackAppRouterNavigationInFlight();
			try {
				const shouldUsePendingRouterState = programmaticTransition;
				if (hasBrowserRouterState()) {
					if (shouldUsePendingRouterState) pendingRouterState = beginPendingBrowserRouterState();
				} else {
					await waitForBrowserRouterStateReady();
					if (!browserNavigationController.isCurrentNavigation(navId)) return;
					if (shouldUsePendingRouterState) pendingRouterState = beginPendingBrowserRouterState();
				}
				const routeManifestLoad = loadNavigationRuntimeRouteManifest();
				if (routeManifestLoad !== null) {
					const routeManifestLoaded = await routeManifestLoad;
					if (!browserNavigationController.isCurrentNavigation(navId)) return;
					if (!routeManifestLoaded) {
						performHardNavigationForScrollIntent(currentHref);
						return;
					}
				}
				const navigationInitiationState = getBrowserRouterState();
				const mountedSlotsHeader = getMountedSlotIdsHeader(navigationInitiationState.elements);
				let mountedLayoutsHeader = navigationKind === "navigate" ? createMountedLayoutsHeader(navigationInitiationState.elements, navigationInitiationState.layoutIds) : null;
				while (true) {
					const url = new URL(currentHref, window.location.origin);
					const requestState = getRequestState(navigationKind, url.pathname, currentPrevNextUrl, activeTraversalIntent?.historyState);
					const requestInterceptionContext = requestState.interceptionContext;
					const requestPreviousNextUrl = requestState.previousNextUrl;
					const shouldSupplementVisibleBranches = navigationKind === "refresh" || navigationKind === "traverse" && !reuseCurrentBfcacheIds;
					const persistedRefreshInterceptions = navigationKind === "refresh" ? resolvePersistedRefreshInterceptions({
						basePath: __basePath,
						refreshUrl: url,
						requestInterceptionContext,
						routeManifest: getBrowserRouteManifest(),
						state: navigationInitiationState
					}) : [];
					const persistedSourcePageRefreshes = shouldSupplementVisibleBranches ? resolvePersistedSourcePageRefreshes({
						activeRoutePaths: navigationKind === "traverse" ? readHistoryStateActiveRoutePaths(activeTraversalIntent?.historyState) ?? [] : void 0,
						basePath: __basePath,
						refreshUrl: url,
						state: navigationKind === "traverse" ? {
							previousNextUrl: requestPreviousNextUrl,
							slotBindings: []
						} : navigationInitiationState
					}).filter((sourcePathAndSearch) => {
						if (persistedRefreshInterceptions.some((interception) => interception.targetPathname === sourcePathAndSearch)) return false;
						return true;
					}) : [];
					const hasSupplementalRefresh = persistedRefreshInterceptions.length > 0 || persistedSourcePageRefreshes.length > 0;
					if (navigationKind === "refresh") historyController.syncCurrentHistoryStatePreviousNextUrl(requestPreviousNextUrl, getBrowserRouterState().bfcacheIds, resolveActiveRoutePaths(getBrowserRouterState().slotBindings));
					setPendingPathname(url.pathname, navId);
					const usesInitialNavigationCachePolicy = navigationKind === "navigate" && currentHref === href && redirectCount === redirectDepth && initialBypassNavigationCache !== void 0;
					const earlyIntentDecision = navigationKind === "navigate" && !usesInitialNavigationCachePolicy ? navigationPlanner.classifyEarlyNavigationIntent({
						basePath: __basePath,
						currentUrlSpace: "appRelativeSnapshot",
						currentHref: clientNavigationSnapshotHref(navigationInitiationState.navigationSnapshot),
						mode: "push",
						scroll: false,
						targetHref: url.href
					}) : null;
					const shouldBypassNavigationCache = usesInitialNavigationCachePolicy ? initialBypassNavigationCache : earlyIntentDecision?.kind === "flightNavigation" && earlyIntentDecision.bypassNavigationCache;
					const requestHeaders = createRscRequestHeaders({
						fetchPriority: "auto",
						interceptionContext: requestInterceptionContext,
						mountedSlotsHeader,
						routerState: {
							pathAndSearch: createSnapshotPathAndSearch(navigationInitiationState.navigationSnapshot),
							routeId: navigationInitiationState.routeId
						}
					});
					const rewrittenNavigationHref = navigationKind === "navigate" && HAS_CLIENT_REWRITES ? resolveLoadedHybridClientRewriteHref(currentHref, __basePath) : null;
					const targetPathAndSearch = formatRscRequestPath(url);
					const additionalPrefetchPathAndSearch = rewrittenNavigationHref && rewrittenNavigationHref !== currentHref ? [rewrittenNavigationHref] : [];
					const settledPrefetchedResponse = peekSettledPrefetchResponseForNavigation({
						additionalRscUrls: additionalPrefetchPathAndSearch,
						bypassNavigationCache: shouldBypassNavigationCache,
						interceptionContext: requestInterceptionContext,
						mountedSlotsHeader,
						navigationKind,
						targetPathAndSearch
					});
					const rscUrl = settledPrefetchedResponse ? resolvePrefetchNavigationResponseUrl({
						additionalRscUrls: additionalPrefetchPathAndSearch,
						origin: window.location.origin,
						responseUrl: settledPrefetchedResponse.url,
						visibleRscUrl: targetPathAndSearch
					}) : await createRscRequestUrl(targetPathAndSearch, requestHeaders);
					const additionalPrefetchRscUrls = settledPrefetchedResponse ? additionalPrefetchPathAndSearch : await Promise.all(additionalPrefetchPathAndSearch.map((href) => createRscRequestUrl(href, requestHeaders)));
					const visitedResponseCandidate = shouldBypassNavigationCache ? {
						cacheKey: AppElementsWire.encodeCacheKey(rscUrl, requestInterceptionContext),
						entry: null,
						facts: {
							candidate: "missing",
							navigationKind
						}
					} : readVisitedResponseCacheCandidate(rscUrl, requestInterceptionContext, mountedSlotsHeader, navigationKind);
					const cachedRoute = applyVisitedResponseCacheCandidateDecision(visitedResponseCandidate, navigationPlanner.classifyVisitedResponseCacheCandidate(visitedResponseCandidate.facts));
					const visitedResponse = cachedRoute === null ? { status: "unavailable" } : { status: "available" };
					const prefetchProbeDecision = navigationPlanner.classifyNavigationPrefetchProbe({
						bypassNavigationCache: shouldBypassNavigationCache,
						navigationKind,
						visitedResponse
					});
					let routeManifest = navigationKind === "navigate" ? getBrowserRouteManifest() : null;
					const hasPrefetchCandidate = settledPrefetchedResponse !== null || prefetchProbeDecision.kind === "probe" && hasPrefetchCacheEntryForNavigation(rscUrl, requestInterceptionContext, mountedSlotsHeader, {
						additionalRscUrls: additionalPrefetchRscUrls,
						notifyInvalidation: false
					});
					const reuseDecision = navigationPlanner.classifyNavigationReuse({
						bypassNavigationCache: shouldBypassNavigationCache,
						navigationKind,
						optimisticRouteShell: routeManifest === null ? {
							reason: "routeManifestMissing",
							status: "unavailable"
						} : { status: "available" },
						prefetch: hasPrefetchCandidate ? { status: "available" } : { status: "unavailable" },
						targetHref: currentHref,
						visitedResponse
					});
					if (reuseDecision.kind === "reuseVisitedResponse" && cachedRoute) {
						const cachedFetchDecision = navigationPlanner.classifyRscFetchResult({
							clientCompatibilityId: clientRscCompatibilityId,
							compatibilityIdHeader: cachedRoute.response.compatibilityIdHeader ?? null,
							currentHref,
							effectiveHistoryUpdateMode: currentHistoryMode ?? "replace",
							hasBody: true,
							isRscContentType: true,
							origin: window.location.origin,
							redirectDepth: redirectCount,
							requestPreviousNextUrl,
							responseOk: true,
							responseUrl: IS_STATIC_EXPORT ? currentHref : cachedRoute.response.url,
							source: "cached",
							streamedRedirectTarget: null
						});
						if (cachedFetchDecision.kind === "hardNavigate") {
							if (cachedFetchDecision.reason === "redirectDepthExhausted") console.error("[vinext] Too many RSC redirects — aborting navigation to prevent infinite loop.");
							performHardNavigationForScrollIntent(cachedFetchDecision.url);
							return;
						}
						if (cachedFetchDecision.kind === "followRedirect") {
							if (navigationKind === "traverse") restoredBfcacheIds = null;
							currentHref = cachedFetchDecision.redirect.href;
							currentHistoryMode = cachedFetchDecision.redirect.historyUpdateMode;
							currentPrevNextUrl = cachedFetchDecision.redirect.previousNextUrl;
							redirectCount = cachedFetchDecision.redirect.redirectDepth;
							continue;
						}
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						const cachedParams = cachedRoute.params;
						const cachedNavigationSnapshot = createClientNavigationRenderSnapshot(currentHref, cachedParams, cachedRoute.response.renderedPathAndSearch);
						const cachedPayload = cachedRoute.elements ? Promise.resolve(cachedRoute.elements) : decodeAppElementsPromise(createFromFetch(Promise.resolve(restoreRscResponse(cachedRoute.response))));
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						const cachedRenderOutcome = await renderNavigationPayload({
							actionType: toActionType(navigationKind),
							historyUpdateMode: currentHistoryMode,
							navigationCommitKind: detachedNavigationCommits ? "authoritative" : void 0,
							navigationInitiationState,
							navigationSnapshot: cachedNavigationSnapshot,
							navId,
							operationLane: toOperationLane(navigationKind),
							params: cachedParams,
							payload: keepOptimisticShellMetadata(cachedPayload),
							payloadOrigin: cachedRoute.elements ? COMMITTED_CACHE_APP_NAVIGATION_PAYLOAD_ORIGIN : VISITED_CACHE_APP_NAVIGATION_PAYLOAD_ORIGIN,
							pendingRouterState: detachedNavigationCommits ? null : pendingRouterState,
							previousNextUrl: requestPreviousNextUrl,
							restoredBfcacheIds,
							reuseCurrentBfcacheIds,
							scrollIntent,
							targetHref: currentHref,
							traversalIntent: activeTraversalIntent,
							visibleCommitMode
						});
						if (cachedRenderOutcome === "hard-navigate") {
							startedHardNavigation = true;
							browserNavigationController.abandonPendingBrowserRouterState(pendingRouterState);
						}
						if (cachedRenderOutcome === "no-commit") {
							if (!browserNavigationController.isCurrentNavigation(navId)) return;
							deleteVisitedResponse(rscUrl, requestInterceptionContext);
							continue;
						}
						return;
					}
					let navResponse;
					let navResponseExpiresAt;
					let navResponseUrl = null;
					let consumedPrefetchSnapshot;
					let prefetchedElements;
					let fallbackReuseDecision = reuseDecision;
					if (reuseDecision.kind === "consumePrefetch") {
						const prefetchedResponse = settledPrefetchedResponse ? consumePrefetchResponse(targetPathAndSearch, requestInterceptionContext, mountedSlotsHeader, { additionalRscUrls: additionalPrefetchPathAndSearch }) : await consumePrefetchResponseForNavigation(rscUrl, requestInterceptionContext, mountedSlotsHeader, {
							additionalRscUrls: additionalPrefetchRscUrls,
							shouldConsume: () => browserNavigationController.isCurrentNavigation(navId)
						});
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						if (prefetchedResponse) {
							navResponse = restoreRscResponse(prefetchedResponse, false);
							navResponseUrl = resolvePrefetchNavigationResponseUrl({
								additionalRscUrls: additionalPrefetchRscUrls,
								origin: window.location.origin,
								responseUrl: prefetchedResponse.url,
								visibleRscUrl: rscUrl
							});
							const publication = prepareConsumedPrefetchResponseForPublication(prefetchedResponse, navResponseUrl);
							consumedPrefetchSnapshot = publication.snapshot;
							prefetchedElements = publication.preparedElements;
							navResponseExpiresAt = publication.expiresAt;
						}
						if (!navResponse) {
							routeManifest = navigationKind === "navigate" ? getBrowserRouteManifest() : null;
							fallbackReuseDecision = navigationPlanner.classifyNavigationReuse({
								bypassNavigationCache: shouldBypassNavigationCache,
								navigationKind,
								optimisticRouteShell: routeManifest === null ? {
									reason: "routeManifestMissing",
									status: "unavailable"
								} : { status: "available" },
								prefetch: { status: "unavailable" },
								targetHref: currentHref,
								visitedResponse: { status: "unavailable" }
							});
						}
					}
					if (!navResponse && fallbackReuseDecision.kind === "attemptOptimisticRouteShell") {
						await learnOptimisticRouteTemplatesFromPrefetchCache({
							interceptionContext: requestInterceptionContext,
							mountedSlotsHeader,
							routeManifest
						});
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						if (routeManifest !== null) {
							const optimisticPayload = resolveOptimisticNavigationPayload({
								basePath: __basePath,
								href: currentHref,
								interceptionContext: requestInterceptionContext,
								mountedSlotsHeader,
								routeManifest,
								templates: optimisticRouteTemplates.templates
							});
							if (optimisticPayload !== null && canCommitOptimisticRouteTemplate({
								currentElements: navigationInitiationState.elements,
								currentLayoutIds: navigationInitiationState.layoutIds,
								currentParams: navigationInitiationState.navigationSnapshot.params,
								isBfcacheIdentityRetained,
								routeManifest,
								shownElements: getBrowserRouterState().elements,
								targetElements: optimisticPayload.elements,
								targetRouteParams: optimisticPayload.routeParams,
								targetUrlParts: optimisticPayload.urlParts,
								template: optimisticPayload.template
							})) {
								detachedNavigationCommits = true;
								optimisticShellElements = optimisticPayload.elements;
								const optimisticNavigationSnapshot = createClientNavigationRenderSnapshot(currentHref, optimisticPayload.params);
								renderNavigationPayload({
									actionType: toActionType(navigationKind),
									historyUpdateMode: currentHistoryMode,
									navigationCommitKind: "detached",
									navigationInitiationState,
									navigationSnapshot: optimisticNavigationSnapshot,
									navId,
									operationLane: toOperationLane(navigationKind),
									params: optimisticPayload.params,
									payload: Promise.resolve(optimisticPayload.elements),
									payloadOrigin: FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN,
									pendingRouterState: null,
									previousNextUrl: requestPreviousNextUrl,
									restoredBfcacheIds,
									reuseCurrentBfcacheIds,
									scrollIntent,
									targetHref: currentHref,
									traversalIntent: activeTraversalIntent,
									visibleCommitMode
								}).catch((error) => {
									if (browserNavigationController.isCurrentNavigation(navId)) console.error("[vinext] Optimistic RSC navigation error:", error);
								});
							}
						}
					}
					let sentMountedLayouts = false;
					if (!navResponse) {
						let liveRequestHeaders = requestHeaders;
						if (mountedLayoutsHeader !== null && requestInterceptionContext === null) {
							liveRequestHeaders = new Headers(requestHeaders);
							liveRequestHeaders.set(VINEXT_MOUNTED_LAYOUTS_HEADER, mountedLayoutsHeader);
							sentMountedLayouts = true;
						}
						navResponse = await fetch(rscUrl, {
							headers: liveRequestHeaders,
							credentials: "include",
							priority: "auto",
							signal: navigationAbortHandle.signal
						});
					}
					if (!browserNavigationController.isCurrentNavigation(navId)) return;
					const navContentType = navResponse.headers.get("content-type") ?? "";
					const isNavigationRscContentType = navContentType.startsWith("text/x-component") || IS_STATIC_EXPORT && navContentType.startsWith("text/plain");
					const navigationResponseUrl = IS_STATIC_EXPORT ? currentHref : navResponseUrl ?? navResponse.url;
					const streamedRedirectTarget = navResponse.headers.get(VINEXT_RSC_REDIRECT_HEADER);
					const streamedRedirectTypeHeader = navResponse.headers.get(VINEXT_RSC_REDIRECT_TYPE_HEADER);
					const streamedRedirectType = streamedRedirectTypeHeader === "push" || streamedRedirectTypeHeader === "replace" ? streamedRedirectTypeHeader : null;
					if (blockDangerousStreamedRscRedirect(navResponse, streamedRedirectTarget)) return;
					const liveFetchDecision = navigationPlanner.classifyRscFetchResult({
						clientCompatibilityId: clientRscCompatibilityId,
						compatibilityIdHeader: navResponse.headers.get(VINEXT_RSC_COMPATIBILITY_ID_HEADER),
						currentHref,
						effectiveHistoryUpdateMode: currentHistoryMode ?? "replace",
						hasBody: navResponse.body !== null,
						isRscContentType: isNavigationRscContentType,
						origin: window.location.origin,
						redirectDepth: redirectCount,
						requestPreviousNextUrl,
						responseOk: navResponse.ok,
						responseUrl: navigationResponseUrl,
						source: "live",
						streamedRedirectTarget,
						streamedRedirectType
					});
					if (liveFetchDecision.kind === "hardNavigate") {
						if (liveFetchDecision.discardBody) navResponse.body?.cancel().catch(() => {});
						if (liveFetchDecision.reason === "redirectDepthExhausted") console.error("[vinext] Too many RSC redirects — aborting navigation to prevent infinite loop.");
						if (liveFetchDecision.reason === "streamedRedirectLoop") console.error("[vinext] RSC streamed redirect resolved to the current URL — aborting navigation to prevent infinite loop.");
						performHardNavigationForScrollIntent(liveFetchDecision.url, liveFetchDecision.hardNavigationMode);
						return;
					}
					if (liveFetchDecision.kind === "followRedirect") {
						if (liveFetchDecision.discardBody) navResponse.body?.cancel().catch(() => {});
						if (navigationKind === "traverse") restoredBfcacheIds = null;
						currentHref = liveFetchDecision.redirect.href;
						currentHistoryMode = liveFetchDecision.redirect.historyUpdateMode;
						currentPrevNextUrl = liveFetchDecision.redirect.previousNextUrl;
						redirectCount = liveFetchDecision.redirect.redirectDepth;
						continue;
					}
					if (!hasSupplementalRefresh) navigationAbortHandle.release();
					const navParams = parseEncodedJsonHeader(navResponse.headers.get("X-Vinext-Params")) ?? (IS_STATIC_EXPORT ? resolveStaticExportRouteParams(currentHref) : {});
					const navigationSnapshot = createClientNavigationRenderSnapshot(currentHref, navParams, parseRenderedPathAndSearchHeader(navResponse.headers.get(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER)));
					const navBody = navResponse.body;
					if (!navBody) return;
					const [reactBranch, cacheBranch] = navBody.tee();
					const reactResponse = stripRscCompletionMetadataResponse(new Response(reactBranch, {
						status: navResponse.status,
						headers: navResponse.headers
					}));
					const cacheBufferPromise = new Response(cacheBranch).arrayBuffer();
					cacheBufferPromise.catch(() => {});
					if (!browserNavigationController.isCurrentNavigation(navId)) return;
					if (prefetchedElements) reactResponse.body?.cancel().catch(() => {});
					let rscPayload = prefetchedElements ? prefetchedElements : decodeAppElementsPromise(createFromFetch(Promise.resolve(reactResponse)));
					if (hasSupplementalRefresh) {
						const supplemental = persistedRefreshInterceptions.map((interception) => (signal) => fetchPersistedInterceptedSlotRefresh({
							interceptionContext: interception.interceptionContext,
							interceptionId: interception.interception.id,
							mountedSlotsHeader,
							signal,
							targetPathname: interception.targetPathname
						}));
						for (const persistedSourcePageRefresh of persistedSourcePageRefreshes) supplemental.push((signal) => fetchPersistedSourcePageRefresh({
							mountedSlotsHeader,
							signal,
							targetPathname: persistedSourcePageRefresh
						}));
						rscPayload = resolveSupplementalRefreshes({
							merge: mergeRefreshedParallelSlot,
							primary: Promise.resolve(rscPayload),
							signal: navigationAbortHandle.signal,
							supplemental
						}).finally(() => {
							navigationAbortHandle.release();
						}).then(requireCompleteSupplementalRefresh);
					}
					if (sentMountedLayouts) {
						const elements = await rscPayload;
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						if (!holdsSkippedLayouts(navigationInitiationState, elements) || !holdsSkippedLayouts(getBrowserRouterState(), elements)) {
							mountedLayoutsHeader = null;
							continue;
						}
						rscPayload = Promise.resolve(elements);
					}
					if (IS_STATIC_EXPORT) {
						const staticExportElements = await rscPayload;
						if (!browserNavigationController.isCurrentNavigation(navId)) return;
						if (!isStaticExportPayloadDeploymentCompatible(staticExportElements)) {
							performHardNavigationForScrollIntent(currentHref);
							return;
						}
						rscPayload = Promise.resolve(staticExportElements);
					}
					if (!browserNavigationController.isCurrentNavigation(navId)) return;
					let committedState = null;
					const renderOutcome = await renderNavigationPayload({
						actionType: toActionType(navigationKind),
						historyUpdateMode: currentHistoryMode,
						navigationCommitKind: detachedNavigationCommits ? "authoritative" : void 0,
						navigationInitiationState,
						navigationSnapshot,
						navigationResponseCompletion: shouldRecoverSamePathSearchCommitOnResponseCompletion({
							basePath: __basePath,
							currentSnapshot: navigationInitiationState.navigationSnapshot,
							navigationKind,
							programmaticTransition,
							targetUrl: url
						}) ? cacheBufferPromise : void 0,
						navId,
						onCommittedState: (state) => {
							committedState = state;
							navigationAbortHandle.release();
						},
						operationLane: toOperationLane(navigationKind),
						params: navParams,
						payload: keepOptimisticShellMetadata(rscPayload),
						payloadOrigin: FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN,
						pendingRouterState: detachedNavigationCommits ? null : pendingRouterState,
						previousNextUrl: requestPreviousNextUrl,
						restoredBfcacheIds,
						reuseCurrentBfcacheIds,
						scrollIntent,
						targetHref: currentHref,
						traversalIntent: activeTraversalIntent,
						visibleCommitMode
					});
					if (renderOutcome === "hard-navigate") {
						startedHardNavigation = true;
						browserNavigationController.abandonPendingBrowserRouterState(pendingRouterState);
					}
					if (renderOutcome !== "committed") return;
					if (hasSupplementalRefresh) {
						clearVisitedResponseCache();
						return;
					}
					committedState ??= getBrowserRouterState();
					try {
						const renderedElements = await rscPayload;
						if (navigationCacheGeneration !== clientNavigationCacheGeneration) return;
						const metadata = AppElementsWire.readMetadata(renderedElements);
						if (navigationCacheGeneration !== clientNavigationCacheGeneration) return;
						const responseSnapshot = consumedPrefetchSnapshot ?? createCachedRscResponseSnapshot(navResponse, await cacheBufferPromise, navigationResponseUrl);
						const cacheRestorable = !(responseSnapshot.completedDynamicStaleTimeSeconds !== void 0) && isCacheRestorableAppPayloadMetadata(metadata);
						const { completedDynamicStaleTimeSeconds: _staticCompletedDynamicStaleTime, dynamicStaleTimeSeconds: _staticDynamicStaleTime, ...staticResponseSnapshot } = responseSnapshot;
						const snapshot = {
							...cacheRestorable ? staticResponseSnapshot : {
								...responseSnapshot,
								...responseSnapshot.dynamicStaleTimeSeconds === void 0 && metadata.dynamicStaleTimeSeconds !== void 0 ? { dynamicStaleTimeSeconds: metadata.dynamicStaleTimeSeconds } : {}
							},
							mountedSlotsHeader: getMountedSlotIdsHeader(renderedElements)
						};
						const prefetchSnapshot = preserveCommittedPrefetchExpiry(snapshot, navResponseExpiresAt);
						const interceptionContext = resolveVisitedResponseInterceptionContext(requestInterceptionContext, metadata.interceptionContext);
						if (cacheRestorable) {
							if (navigationCacheGeneration !== clientNavigationCacheGeneration) return;
							storeVisitedResponseSnapshot(rscUrl, interceptionContext, snapshot, navParams, PREFETCH_CACHE_TTL, mountedSlotsHeader, void 0, true, prefetchSnapshot, true);
						} else {
							const state = committedState;
							const committedElements = {
								...state.elements,
								[AppElementsWire.keys.layoutIds]: state.layoutIds,
								[AppElementsWire.keys.skippedLayoutIds]: [],
								[AppElementsWire.keys.slotBindings]: state.slotBindings
							};
							if (navigationCacheGeneration !== clientNavigationCacheGeneration) return;
							storeVisitedResponseSnapshot(rscUrl, interceptionContext, snapshot, navParams, DYNAMIC_NAVIGATION_CACHE_TTL, mountedSlotsHeader, committedElements, isCompleteAppPayloadMetadata(metadata), prefetchSnapshot, interceptionContext !== null || hasNavigationResponseHistoryLifetime(snapshot));
						}
					} catch {}
					return;
				}
			} catch (error) {
				if (!browserNavigationController.isCurrentNavigation(navId)) return;
				if (!isPageUnloading) console.error("[vinext] RSC navigation error:", error);
				performHardNavigationForScrollIntent(navigationPlanner.classifyRscNavigationError({ currentHref }).url);
			} finally {
				navigationAbortHandle.release();
				browserNavigationController.finalizeNavigation(navId, pendingRouterState);
				discardedServerActionRefreshScheduler.markNavigationSettled();
				releaseNavigationInFlight();
				if (startedHardNavigation) await waitForMpaNavigationRestore();
			}
		},
		readVisitedResponseForFullPrefetch: (rscUrls, interceptionContext, mountedSlotsHeader) => findVisitedResponseForFullPrefetch(visitedResponseCache, rscUrls, interceptionContext, mountedSlotsHeader),
		preparePrefetchResponse: (response) => {
			if (!isRscResponseCompatible(response.headers.get("X-Vinext-RSC-Compatibility-Id"))) return Promise.reject(/* @__PURE__ */ new Error("[vinext] Prefetched another deployment's payload"));
			return decodeAppElementsPromise(createFromFetch(Promise.resolve(response)));
		},
		claimCurrentHistoryTreeSnapshot: (historyUpdateMode, previousHistoryState) => historyController.claimCurrentHistoryTreeSnapshot(historyUpdateMode, previousHistoryState),
		commitAppOwnedHistoryStateWrite: (historyUpdateMode, previousHistoryState) => historyController.commitAppOwnedHistoryStateWrite(historyUpdateMode, previousHistoryState),
		discardPendingNavigation: () => {
			if (browserNavigationController.discardPendingNavigation(historyController.readCurrentTreeSnapshot())) navigationAbortCoordinator.abortActive();
		},
		flushCommittingNavigationUrl: () => {
			flushPendingHistoryRestoreCommit();
			browserNavigationController.flushCommittingNavigationUrl();
		}
	});
	const handlePopstate = createPopstateRestoreHandler({
		getActiveNavigationId: browserNavigationController.getActiveNavigationId.bind(browserNavigationController),
		getPendingNavigation: () => window.__VINEXT_RSC_PENDING__,
		getNavigate: () => getNavigationRuntime()?.functions.navigate,
		isCurrentNavigation: browserNavigationController.isCurrentNavigation.bind(browserNavigationController),
		notifyAppRouterTransitionStart: (href) => {
			notifyAppRouterTransitionStart(href, "traverse");
		},
		restorePopstateScrollPosition,
		setPendingNavigation: (pendingNavigation) => {
			window.__VINEXT_RSC_PENDING__ = pendingNavigation;
		},
		shouldSkipScrollRestore: (navId) => synchronousPopstateScrollRestoreNavigationId === navId
	});
	window.addEventListener("popstate", (event) => {
		const href = window.location.href;
		const isExternalHistoryEntry = isExternalHistoryState(event.state);
		if (shouldCommitPopstateUrlWithoutNavigation({
			historyState: event.state,
			isCurrentExternalHistoryTree: historyController.isCurrentExternalHistoryTree(event.state),
			isSameAppRouteTarget: isSameAppRoutePopstateTarget(href)
		})) {
			notifyAppRouterTransitionStart(href, "traverse");
			historyController.commitTraversalIndexFromHistoryState(event.state);
			commitClientNavigationState();
			restorePopstateScrollPosition(event.state);
			return;
		}
		const snapshotNavigationId = browserNavigationController.beginNavigation();
		if (restoreHistoryStateSnapshot(event.state, snapshotNavigationId, () => {
			navigationAbortCoordinator.abortActive();
			notifyAppRouterTransitionStart(href, "traverse");
		}, isExternalHistoryEntry)) {
			window.__VINEXT_RSC_PENDING__ = null;
			restoreSynchronousPopstateScrollPosition({
				getActiveNavigationId: () => browserNavigationController.getActiveNavigationId(),
				isCurrentNavigation: (navId) => browserNavigationController.isCurrentNavigation(navId),
				markScrollRestoreConsumed: (navId) => {
					synchronousPopstateScrollRestoreNavigationId = navId;
				},
				restorePopstateScrollPosition
			}, event.state);
			browserNavigationController.finalizeNavigation(snapshotNavigationId, null);
			return;
		}
		browserNavigationController.finalizeNavigation(snapshotNavigationId, null);
		handlePopstate(event);
	});
	if (import.meta.env.DEV && import.meta.hot) {
		const applyRscHmrUpdate = async (updateId) => {
			if (updateId !== latestRscHmrUpdateId) return;
			if (document.documentElement.id === "__next_error__") {
				window.location.reload();
				return;
			}
			if (browserRouterStateHasEverCommitted && !browserNavigationController.hasBrowserRouterState()) {
				window.location.reload();
				return;
			}
			await waitForBrowserRouterStateReady();
			if (updateId !== latestRscHmrUpdateId) return;
			if (!browserNavigationController.hasBrowserRouterState()) return;
			clearClientNavigationCaches();
			devErrorOverlay?.dismissOverlay();
			const hmrHeaders = createRscRequestHeaders({ mountedSlotsHeader: getMountedSlotIdsHeader(browserNavigationController.getBrowserRouterState().elements) });
			const hmrHref = window.location.href;
			const hmrParams = latestClientParams;
			const sameQuerySnapshot = withRenderedSearchOf(createClientNavigationRenderSnapshot(hmrHref, hmrParams), browserNavigationController.getBrowserRouterState().navigationSnapshot);
			const hmrResponse = fetch(await createRscRequestUrl(window.location.pathname + window.location.search, hmrHeaders), { headers: hmrHeaders });
			await browserNavigationController.hmrReplaceTree(decodeAppElementsPromise(createFromFetch(hmrResponse.then(stripRscCompletionMetadataResponse))), hmrResponse.then((response) => {
				const renderedPathAndSearch = parseRenderedPathAndSearchHeader(response.headers.get(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER));
				return renderedPathAndSearch === null ? sameQuerySnapshot : createClientNavigationRenderSnapshot(hmrHref, hmrParams, renderedPathAndSearch);
			}));
		};
		const handleRscUpdate = async (updateId) => {
			try {
				await waitForRscHmrSettle();
				await applyRscHmrUpdate(updateId);
			} catch (error) {
				console.error("[vinext] RSC HMR error:", error);
			}
		};
		import.meta.hot.on("rsc:update", () => {
			const updateId = ++latestRscHmrUpdateId;
			handleRscUpdate(updateId);
		});
	}
}
if (typeof document !== "undefined") {
	installWindowNext({
		appDir: true,
		router: appRouterInstance
	});
	window.addEventListener("pagehide", () => {
		isPageUnloading = true;
	});
	window.addEventListener("pageshow", (event) => {
		isPageUnloading = false;
		if (event.persisted) {
			mpaNavigationScheduler.reset();
			mpaNavigationTree?.restore();
			mpaNavigationRestore?.resolve();
			mpaNavigationRestore = null;
		}
	});
	main();
}
//#endregion
export {};
