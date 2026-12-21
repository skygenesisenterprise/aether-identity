import { stripBasePath } from "../utils/base-path.js";
import { withBasePath } from "../shims/url-utils.js";
import { clearAppNavigationFailureTarget, getAppNavigationFailureTarget } from "../client/app-nav-failure-handler.js";
import { activateNavigationSnapshot, clearPendingPathname, commitClientNavigationState, createSnapshotPathAndSearch } from "../shims/navigation.js";
import { resolveActiveRoutePaths } from "./app-history-state.js";
import { claimAppRouterScrollIntentForCommit, clearAppRouterScrollIntent, consumeAppRouterScrollIntent } from "../shims/app-router-scroll-state.js";
import { resolveServerActionOperationLane, shouldScheduleRefreshForDiscardedServerAction } from "./app-browser-action-result.js";
import { FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN, createPendingNavigationCommit, createPendingNavigationCommitFromElements } from "./app-browser-state.js";
import { applyApprovedVisibleCommit, approveHmrVisibleCommit, approvePendingNavigationCommit, resolveAndClassifyNavigationCommit } from "./app-browser-visible-commit.js";
import { startTransition, useInsertionEffect, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
//#region src/server/app-browser-navigation-controller.ts
const HARD_NAVIGATION_LOOP_GUARD_KEY = "__vinext_hard_navigation_target__";
function normalizeBrowserHref(href) {
	try {
		return new URL(href, window.location.href).href;
	} catch {
		return href;
	}
}
function readHardNavigationLoopGuard() {
	try {
		return window.sessionStorage.getItem(HARD_NAVIGATION_LOOP_GUARD_KEY);
	} catch {
		return null;
	}
}
function writeHardNavigationLoopGuard(targetHref) {
	try {
		window.sessionStorage.setItem(HARD_NAVIGATION_LOOP_GUARD_KEY, targetHref);
		return window.sessionStorage.getItem(HARD_NAVIGATION_LOOP_GUARD_KEY) === targetHref;
	} catch {
		return false;
	}
}
function clearHardNavigationLoopGuard() {
	try {
		window.sessionStorage.removeItem(HARD_NAVIGATION_LOOP_GUARD_KEY);
	} catch {}
}
function navigateDocumentDirectly(href, mode) {
	if (mode === "replace") window.location.replace(href);
	else window.location.assign(href);
}
function performHardNavigationWithLoopGuard(href, mode = "assign", navigateDocument = navigateDocumentDirectly) {
	const targetHref = normalizeBrowserHref(href);
	const currentHref = normalizeBrowserHref(window.location.href);
	if (readHardNavigationLoopGuard() === targetHref && currentHref === targetHref) {
		clearHardNavigationLoopGuard();
		console.error(`[vinext] Prevented repeated hard navigation to ${targetHref}; leaving the current document in place to avoid a reload loop.`);
		return false;
	}
	if (!writeHardNavigationLoopGuard(targetHref) && currentHref === targetHref) {
		console.error(`[vinext] Hard navigation to ${targetHref} requires a reload-loop guard, but sessionStorage is unavailable; leaving the current document in place.`);
		return false;
	}
	navigateDocument(href, mode);
	return true;
}
function createBasePathStrippedPathAndSearch(url, basePath) {
	const pathname = stripBasePath(url.pathname, basePath);
	const query = new URLSearchParams(url.search).toString();
	return query === "" ? pathname : `${pathname}?${query}`;
}
function isSnapshotTargetHref(basePath, snapshot, targetHref) {
	try {
		const baseHref = typeof window === "undefined" ? "http://localhost" : window.location.href;
		return createBasePathStrippedPathAndSearch(new URL(targetHref, baseHref), basePath) === createSnapshotPathAndSearch(snapshot);
	} catch {
		return false;
	}
}
function createAppBrowserNavigationController(deps = {}) {
	const basePath = deps.basePath ?? "";
	const commitClientNavigationStateImpl = deps.commitClientNavigationState ?? commitClientNavigationState;
	const performHardNavigation = deps.performHardNavigation ?? ((href, mode) => performHardNavigationWithLoopGuard(href, mode, deps.navigateDocument));
	const getRouteManifest = deps.getRouteManifest ?? (() => null);
	const loadRouteManifest = deps.loadRouteManifest ?? (() => null);
	const syncHistoryStatePreviousNextUrl = deps.syncHistoryStatePreviousNextUrl ?? (() => {});
	let nextNavigationRenderId = 0;
	let activeNavigationId = 0;
	let pendingUserNavigationId = null;
	let pendingUserNavigationLane = null;
	let committingNavigationRenderId = null;
	let pendingUserNavigationCommitStarted = false;
	let latestHmrUpdateId = 0;
	const pendingNavigationCommits = /* @__PURE__ */ new Map();
	const pendingNavigationFailureTargets = /* @__PURE__ */ new Map();
	const pendingNavigationPrePaintEffects = /* @__PURE__ */ new Map();
	const snapshotRenderIds = /* @__PURE__ */ new Set();
	let pendingUserNavigationShellHref = null;
	let retiredNavigationUrl = null;
	let setBrowserRouterState = null;
	let browserRouterStateRef = null;
	let activePendingBrowserRouterState = null;
	let resolveBrowserRouterStateReady = null;
	let browserRouterStateReadyPromise = null;
	let browserRouterStateHasCommitted = false;
	function getBrowserRouterStateSetter() {
		if (!setBrowserRouterState) throw new Error("[vinext] Browser router state setter is not initialized");
		return setBrowserRouterState;
	}
	function getBrowserRouterState() {
		if (!browserRouterStateRef) throw new Error("[vinext] Browser router state is not initialized");
		return browserRouterStateRef.current;
	}
	function waitForBrowserRouterStateReady() {
		if (browserRouterStateRef || browserRouterStateHasCommitted) return Promise.resolve();
		if (!browserRouterStateReadyPromise) browserRouterStateReadyPromise = new Promise((resolve) => {
			resolveBrowserRouterStateReady = resolve;
		});
		return browserRouterStateReadyPromise;
	}
	function markBrowserRouterStateReady() {
		browserRouterStateHasCommitted = true;
		const resolveReady = resolveBrowserRouterStateReady;
		resolveBrowserRouterStateReady = null;
		browserRouterStateReadyPromise = null;
		resolveReady?.();
	}
	function beginNavigation() {
		latestHmrUpdateId += 1;
		activeNavigationId += 1;
		pendingUserNavigationId = activeNavigationId;
		pendingUserNavigationLane = null;
		pendingUserNavigationCommitStarted = false;
		pendingUserNavigationShellHref = null;
		retiredNavigationUrl = null;
		return activeNavigationId;
	}
	function getActiveNavigationId() {
		return activeNavigationId;
	}
	function allocateRenderId() {
		nextNavigationRenderId += 1;
		return nextNavigationRenderId;
	}
	function hasBrowserRouterState() {
		return browserRouterStateRef !== null;
	}
	function isCurrentNavigation(navId) {
		return navId === activeNavigationId;
	}
	function beginPendingBrowserRouterState() {
		const setter = getBrowserRouterStateSetter();
		if (activePendingBrowserRouterState && !activePendingBrowserRouterState.settled) {
			activePendingBrowserRouterState.settled = true;
			activePendingBrowserRouterState.resolve(getBrowserRouterState());
		}
		let resolvePending;
		const promise = new Promise((resolve) => {
			resolvePending = resolve;
		});
		if (!resolvePending) throw new Error("[vinext] Failed to initialize browser router promise");
		const pending = {
			promise,
			resolve: resolvePending,
			settled: false
		};
		activePendingBrowserRouterState = pending;
		setter(promise);
		return pending;
	}
	function settlePendingBrowserRouterState(pending) {
		if (!pending || pending.settled) return;
		pending.settled = true;
		pending.resolve(getBrowserRouterState());
		if (activePendingBrowserRouterState === pending) activePendingBrowserRouterState = null;
	}
	function abandonPendingBrowserRouterState(pending) {
		if (!pending || pending.settled) return;
		pending.settled = true;
		if (activePendingBrowserRouterState === pending) activePendingBrowserRouterState = null;
	}
	function finalizeNavigation(navId, pending) {
		settlePendingBrowserRouterState(pending);
		if (isCurrentNavigation(navId)) {
			pendingUserNavigationId = null;
			pendingUserNavigationLane = null;
			pendingUserNavigationShellHref = null;
			retiredNavigationUrl = null;
			clearPendingPathname(navId);
		}
	}
	/**
	* Discard the user navigation that has not committed yet, keeping
	* `visibleState` (the committed tree) on screen. Next.js does the same when
	* a raw history.pushState/replaceState dispatches ACTION_RESTORE: the
	* pending action is marked discarded and the restore commits the current
	* tree in a transition, which replaces the navigation's suspended one.
	* Returns whether a navigation was discarded.
	*/
	function discardPendingNavigation(visibleState) {
		if (pendingUserNavigationId === null || pendingUserNavigationCommitStarted) return false;
		if (pendingUserNavigationShellHref !== null) {
			retiredNavigationUrl = {
				navigationId: pendingUserNavigationId,
				href: pendingUserNavigationShellHref
			};
			for (const renderId of pendingNavigationPrePaintEffects.keys()) releaseRenderSnapshot(renderId);
			return false;
		}
		activeNavigationId += 1;
		pendingUserNavigationId = null;
		pendingUserNavigationLane = null;
		clearAppRouterScrollIntent();
		for (const renderId of pendingNavigationPrePaintEffects.keys()) {
			pendingNavigationPrePaintEffects.delete(renderId);
			releaseRenderSnapshot(renderId);
		}
		clearCommittedNavigationFailureTargets(nextNavigationRenderId);
		settleNavigationCommits(nextNavigationRenderId, false);
		if (visibleState && setBrowserRouterState) {
			const setter = setBrowserRouterState;
			startTransition(() => {
				setter(visibleState);
			});
		}
		return true;
	}
	/**
	* Publish the URL update of a navigation render React is committing right
	* now. Its history entry is already written, but publishing normally runs in
	* NavigationCommitSignal's layout effect, after the route's own layout
	* effects. Called before a raw history write from such an effect, so the
	* write is published on top of the destination's.
	*/
	function flushCommittingNavigationUrl() {
		if (committingNavigationRenderId !== null) drainPrePaintEffects(committingNavigationRenderId);
	}
	function releaseRenderSnapshot(renderId) {
		if (snapshotRenderIds.delete(renderId)) commitClientNavigationStateImpl(void 0, { releaseSnapshot: true });
	}
	function isRetiredNavigationUrl(navId, targetHref) {
		return retiredNavigationUrl !== null && retiredNavigationUrl.navigationId === navId && retiredNavigationUrl.href === normalizeBrowserHref(targetHref);
	}
	function writeNavigationRenderHistory(renderId) {
		const effect = pendingNavigationPrePaintEffects.get(renderId);
		const writeHistory = effect?.writeHistory;
		if (!effect || !writeHistory) return;
		effect.writeHistory = null;
		writeHistory();
	}
	/**
	* Run all queued pre-paint effects for renderIds up to and including the
	* given renderId. When React supersedes a startTransition update (rapid
	* clicks on same-route links), the superseded NavigationCommitSignal never
	* mounts, so its pre-paint effect never fires. By draining all effects
	* <= the committed renderId here, the winning transition cleans up after
	* any superseded ones, keeping the counter balanced.
	*
	* Invariant: each superseded navigation gets a commitClientNavigationState()
	* to balance the activateNavigationSnapshot() from its renderNavigationPayload call.
	*/
	function drainPrePaintEffects(upToRenderId) {
		for (const [id, effect] of pendingNavigationPrePaintEffects) {
			if (id > upToRenderId) continue;
			pendingNavigationPrePaintEffects.delete(id);
			if (id === upToRenderId) {
				effect.writeHistory?.();
				effect.publish();
			} else releaseRenderSnapshot(id);
		}
	}
	/**
	* Settle all pending navigation renders through the supplied renderId. Only
	* the exact render whose layout effect ran is a successful commit; older
	* superseded renders and cleanup-only settlements resolve as no-commit.
	*/
	function settleNavigationCommits(renderId, committed) {
		for (const [pendingId, pendingCommit] of pendingNavigationCommits) {
			if (pendingId > renderId) continue;
			pendingNavigationCommits.delete(pendingId);
			const didCommit = committed && pendingId === renderId;
			if (didCommit && pendingCommit.committedState !== null) pendingCommit.onCommittedState?.(pendingCommit.committedState);
			pendingCommit.resolve(didCommit);
		}
	}
	/**
	* Runs when React starts committing a render, before it changes the route
	* tree's DOM, and writes the render's history entry.
	*/
	function beginNavigationRenderCommit(renderId) {
		committingNavigationRenderId = renderId;
		const committingCommit = pendingNavigationCommits.get(renderId);
		const committingOperation = committingCommit?.committedState?.activeOperation;
		if (committingCommit && committingOperation?.navigationCommitKind === "detached" && committingOperation.navigationId === pendingUserNavigationId) pendingUserNavigationShellHref = normalizeBrowserHref(committingCommit.targetHref);
		else pendingUserNavigationCommitStarted = true;
		clearCommittedNavigationFailureTargets(renderId);
		writeNavigationRenderHistory(renderId);
	}
	function commitNavigationRender(renderId) {
		committingNavigationRenderId = null;
		drainPrePaintEffects(renderId);
		settleNavigationCommits(renderId, true);
	}
	function clearCommittedNavigationFailureTargets(renderId) {
		for (const [pendingId, targetHref] of pendingNavigationFailureTargets) {
			if (pendingId > renderId) continue;
			pendingNavigationFailureTargets.delete(pendingId);
			clearAppNavigationFailureTarget(targetHref);
		}
	}
	async function hmrReplaceTree(nextElements, pendingNavigationSnapshot) {
		const hmrUpdateId = ++latestHmrUpdateId;
		const startedDuringUserNavigation = pendingUserNavigationLane === "navigation";
		if (!hasBrowserRouterState()) return;
		const currentState = getBrowserRouterState();
		const renderId = allocateRenderId();
		const [navigationSnapshot, , routeManifestLoaded] = await Promise.all([
			pendingNavigationSnapshot,
			nextElements,
			loadRouteManifest()
		]);
		const pending = await createPendingNavigationCommit({
			currentState,
			nextElements,
			navigationSnapshot,
			operationLane: "hmr",
			payloadOrigin: FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN,
			renderId,
			type: "replace"
		});
		if (hmrUpdateId !== latestHmrUpdateId || startedDuringUserNavigation) return;
		if (!hasBrowserRouterState()) return;
		if (routeManifestLoaded === false) {
			performHardNavigation(withBasePath(createSnapshotPathAndSearch(navigationSnapshot), basePath));
			return;
		}
		const approval = approveHmrVisibleCommit({
			currentState: getBrowserRouterState(),
			pending,
			routeManifest: deps.getRouteManifest?.() ?? null,
			targetHref: createSnapshotPathAndSearch(navigationSnapshot)
		});
		if (approval.approvedCommit) {
			const approvedHmrCommit = approval.approvedCommit;
			startTransition(() => {
				dispatchVisibleCommit(approvedHmrCommit);
			});
		} else if (approval.decision.disposition === "hard-navigate") performHardNavigation(createSnapshotPathAndSearch(navigationSnapshot));
	}
	/**
	* Rendered before the route tree (see createAppRouteTree). Insertion effects
	* run in the mutation phase, in tree order, after each component's own
	* subtree mutations, so this one runs before React changes the route tree's
	* DOM. An effect on NavigationCommitSignal itself would run after them.
	*/
	function NavigationHistoryCommit({ renderId }) {
		useInsertionEffect(() => {
			beginNavigationRenderCommit(renderId);
		}, [renderId]);
		return null;
	}
	function NavigationCommitSignal({ renderId, children }) {
		useLayoutEffect(() => {
			commitNavigationRender(renderId);
			return () => {
				settleNavigationCommits(renderId, false);
			};
		}, [renderId]);
		return children;
	}
	function dispatchApprovedVisibleCommit(renderId, commit, pendingRouterState, visibleCommitMode, republishPendingRouterState) {
		const setter = getBrowserRouterStateSetter();
		const pendingCommit = pendingNavigationCommits.get(renderId);
		const captureCandidateState = (state) => {
			if (pendingCommit) pendingCommit.committedState = state;
			return state;
		};
		if (pendingRouterState) {
			if (pendingRouterState.settled) return;
			const committedState = captureCandidateState(applyApprovedVisibleCommit(getBrowserRouterState(), commit));
			pendingRouterState.settled = true;
			pendingRouterState.resolve(committedState);
			if (activePendingBrowserRouterState === pendingRouterState) activePendingBrowserRouterState = null;
			if (republishPendingRouterState) startTransition(() => {
				setter(committedState);
			});
			return;
		}
		if (visibleCommitMode === "synchronous") {
			flushSync(() => {
				const committedState = captureCandidateState(applyApprovedVisibleCommit(getBrowserRouterState(), commit));
				setter(committedState);
			});
			return;
		}
		startTransition(() => {
			const committedState = captureCandidateState(applyApprovedVisibleCommit(getBrowserRouterState(), commit));
			setter(committedState);
		});
	}
	/** Calls the setter directly; the caller chooses the update's priority. */
	function dispatchVisibleCommit(commit) {
		getBrowserRouterStateSetter()(applyApprovedVisibleCommit(getBrowserRouterState(), commit));
	}
	function createRestoredHistorySnapshotCommit(options) {
		const operation = {
			id: options.renderId,
			lane: "traverse",
			startedVisibleCommitVersion: options.currentState.visibleCommitVersion,
			state: "pending"
		};
		return {
			action: {
				bfcacheIds: options.restoredState.bfcacheIds,
				elements: options.restoredState.elements,
				interception: options.restoredState.interception,
				interceptionContext: options.restoredState.interceptionContext,
				layoutIds: options.restoredState.layoutIds,
				navigationSnapshot: options.restoredState.navigationSnapshot,
				operation,
				previousNextUrl: options.restoredState.previousNextUrl,
				renderId: options.renderId,
				rootLayoutTreePath: options.restoredState.rootLayoutTreePath,
				reuseCurrentBfcacheIds: false,
				routeId: options.restoredState.routeId,
				skippedLayoutIds: [],
				slotBindings: options.restoredState.slotBindings,
				type: "traverse"
			},
			interception: options.restoredState.interception,
			interceptionContext: options.restoredState.interceptionContext,
			previousNextUrl: options.restoredState.previousNextUrl,
			rootLayoutTreePath: options.restoredState.rootLayoutTreePath,
			routeId: options.restoredState.routeId,
			restoredHistorySnapshot: true,
			skippedLayoutIds: []
		};
	}
	function restoreHistorySnapshotVisibleState(options) {
		if (!options.restoreCopiedExternalHistoryEntry && !isSnapshotTargetHref(basePath, options.state.navigationSnapshot, options.targetHref)) return false;
		const approvalTargetHref = options.restoreCopiedExternalHistoryEntry ? createSnapshotPathAndSearch(options.state.navigationSnapshot) : options.targetHref;
		const currentState = getBrowserRouterState();
		const pending = createRestoredHistorySnapshotCommit({
			currentState,
			renderId: allocateRenderId(),
			restoredState: options.state
		});
		const approval = approvePendingNavigationCommit({
			activeNavigationId,
			currentState,
			pending,
			routeManifest: getRouteManifest(),
			startedNavigationId: options.navId,
			targetHref: approvalTargetHref
		});
		if (approval.approvedCommit === null) return false;
		options.beforeCommit?.();
		dispatchVisibleCommit(approval.approvedCommit);
		return true;
	}
	function notifyDiscardedServerActionRevalidation(lifecycleOptions) {
		const revalidation = lifecycleOptions?.revalidation ?? "none";
		if (!shouldScheduleRefreshForDiscardedServerAction(revalidation)) return;
		lifecycleOptions?.onDiscardedRevalidation?.();
	}
	function isSamePathSearchHashCommit(targetHref) {
		if (typeof window === "undefined") return false;
		try {
			const currentUrl = new URL(window.location.href);
			const targetUrl = new URL(targetHref, currentUrl.href);
			return targetUrl.origin === currentUrl.origin && targetUrl.pathname === currentUrl.pathname && targetUrl.search !== currentUrl.search && targetUrl.hash !== "";
		} catch {
			return false;
		}
	}
	function shouldRepublishPendingRouterState(options) {
		if (options.actionType === "traverse") return false;
		if (options.historyUpdateMode === void 0) return false;
		if (options.scrollIntent?.hash == null) return false;
		return isSamePathSearchHashCommit(options.targetHref);
	}
	async function renderNavigationPayload(options) {
		const routeManifestLoad = loadRouteManifest();
		if (routeManifestLoad !== null && !await routeManifestLoad) {
			settlePendingBrowserRouterState(options.pendingRouterState);
			consumeAppRouterScrollIntent(options.scrollIntent ?? null);
			if (isCurrentNavigation(options.navId)) performHardNavigation(options.targetHref, options.historyUpdateMode === "push" ? "assign" : "replace");
			return "no-commit";
		}
		if (options.navId === pendingUserNavigationId) pendingUserNavigationLane = options.operationLane;
		const renderId = allocateRenderId();
		const failureTarget = getAppNavigationFailureTarget(options.targetHref);
		if (failureTarget) pendingNavigationFailureTargets.set(renderId, failureTarget);
		let resolveCommitted;
		const committed = new Promise((resolve) => {
			resolveCommitted = resolve;
			pendingNavigationCommits.set(renderId, {
				committedState: null,
				onCommittedState: options.onCommittedState,
				resolve,
				targetHref: options.targetHref
			});
		});
		try {
			const pendingOptions = {
				currentState: options.navigationInitiationState,
				navigationCommitKind: options.navigationCommitKind,
				navigationId: options.navId,
				navigationSnapshot: options.navigationSnapshot,
				operationLane: options.operationLane,
				payloadOrigin: options.payloadOrigin,
				previousNextUrl: options.previousNextUrl,
				renderId,
				restoredBfcacheIds: options.restoredBfcacheIds,
				reuseCurrentBfcacheIds: options.reuseCurrentBfcacheIds,
				type: options.actionType
			};
			const pending = options.nextElements instanceof Promise ? await createPendingNavigationCommit({
				...pendingOptions,
				nextElements: options.nextElements
			}) : createPendingNavigationCommitFromElements({
				...pendingOptions,
				nextElements: options.nextElements
			});
			const approval = approvePendingNavigationCommit({
				activeNavigationId,
				currentState: getBrowserRouterState(),
				pending,
				routeManifest: getRouteManifest(),
				startedNavigationId: options.navId,
				targetHref: options.targetHref
			});
			if (approval.decision.disposition === "no-commit") {
				settlePendingBrowserRouterState(options.pendingRouterState);
				pendingNavigationFailureTargets.delete(renderId);
				if (failureTarget) clearAppNavigationFailureTarget(failureTarget);
				pendingNavigationCommits.delete(renderId);
				resolveCommitted?.(false);
				consumeAppRouterScrollIntent(options.scrollIntent ?? null);
				return "no-commit";
			}
			if (approval.decision.disposition === "hard-navigate") {
				pendingNavigationFailureTargets.delete(renderId);
				pendingNavigationCommits.delete(renderId);
				consumeAppRouterScrollIntent(options.scrollIntent ?? null);
				if (performHardNavigation(options.targetHref, options.historyUpdateMode === "push" ? "assign" : "replace")) {
					abandonPendingBrowserRouterState(options.pendingRouterState);
					return "hard-navigate";
				}
				settlePendingBrowserRouterState(options.pendingRouterState);
				if (failureTarget) clearAppNavigationFailureTarget(failureTarget);
				return "no-commit";
			}
			const approvedCommit = approval.approvedCommit;
			if (approvedCommit === null) throw new Error("[vinext] Commit decision did not approve a visible commit");
			const approvedVisibleState = applyApprovedVisibleCommit(getBrowserRouterState(), approvedCommit);
			const commitEffect = options.createNavigationCommitEffect({
				activeRoutePaths: resolveActiveRoutePaths(approvedVisibleState.slotBindings),
				bfcacheIds: approvedVisibleState.bfcacheIds,
				href: options.targetHref,
				historyUpdateMode: options.historyUpdateMode,
				navId: options.navId,
				params: options.params,
				previousNextUrl: approvedCommit.previousNextUrl,
				targetHistoryIndex: options.targetHistoryIndex
			});
			pendingNavigationPrePaintEffects.set(renderId, {
				writeHistory: () => {
					commitEffect.writeHistory({ keepCurrentUrl: isRetiredNavigationUrl(options.navId, options.targetHref) });
				},
				publish: () => {
					commitEffect.publish({ releaseSnapshot: snapshotRenderIds.delete(renderId) });
				}
			});
			claimAppRouterScrollIntentForCommit(options.scrollIntent, renderId);
			if (!isRetiredNavigationUrl(options.navId, options.targetHref)) {
				activateNavigationSnapshot();
				snapshotRenderIds.add(renderId);
			}
			dispatchApprovedVisibleCommit(renderId, approvedCommit, options.pendingRouterState, options.visibleCommitMode ?? "transition", shouldRepublishPendingRouterState(options));
			if (options.navigationResponseCompletion) options.navigationResponseCompletion.then(() => {
				if (!isCurrentNavigation(options.navId) || !hasBrowserRouterState()) return;
				const committedState = pendingNavigationCommits.get(renderId)?.committedState;
				if (!committedState) return;
				startTransition(() => {
					getBrowserRouterStateSetter()(committedState);
				});
			}, () => {});
		} catch (error) {
			pendingNavigationFailureTargets.delete(renderId);
			pendingNavigationPrePaintEffects.delete(renderId);
			pendingNavigationCommits.delete(renderId);
			if (snapshotRenderIds.delete(renderId)) commitClientNavigationStateImpl(options.navId);
			settlePendingBrowserRouterState(options.pendingRouterState);
			resolveCommitted?.(false);
			throw error;
		}
		return committed.then((didCommit) => didCommit ? "committed" : "no-commit");
	}
	async function commitSameUrlNavigatePayload(nextElements, navigationSnapshot, returnValue, actionInitiationState, lifecycleOptions) {
		const currentState = actionInitiationState ?? getBrowserRouterState();
		const startedNavigationId = lifecycleOptions?.startedNavigationId ?? activeNavigationId;
		const targetHref = lifecycleOptions?.targetHref ?? window.location.href;
		const routeManifestLoad = loadRouteManifest();
		if (routeManifestLoad !== null && !await routeManifestLoad) {
			if (isCurrentNavigation(startedNavigationId)) {
				performHardNavigation(targetHref);
				return;
			}
			notifyDiscardedServerActionRevalidation(lifecycleOptions);
			return resolveSameUrlActionReturnValue(returnValue);
		}
		const { approvedCommit, decision, pending, trace: _navigationTrace } = await resolveAndClassifyNavigationCommit({
			activeNavigationId,
			currentState,
			getActiveNavigationId: () => activeNavigationId,
			getCurrentStateForApproval: getBrowserRouterState,
			navigationSnapshot,
			nextElements,
			renderId: allocateRenderId(),
			operationLane: resolveServerActionOperationLane(lifecycleOptions?.revalidation ?? "none"),
			payloadOrigin: FRESH_APP_NAVIGATION_PAYLOAD_ORIGIN,
			startedNavigationId,
			routeManifest: getRouteManifest(),
			targetHref,
			type: "navigate"
		});
		if (decision.disposition === "hard-navigate") {
			performHardNavigation(targetHref);
			return;
		}
		if (approvedCommit) {
			const latestApproval = approvePendingNavigationCommit({
				activeNavigationId,
				currentState: getBrowserRouterState(),
				pending,
				routeManifest: getRouteManifest(),
				startedNavigationId,
				targetHref
			});
			if (latestApproval.decision.disposition === "hard-navigate") {
				performHardNavigation(targetHref);
				return;
			}
			if (latestApproval.approvedCommit) {
				const approvedRevalidationCommit = latestApproval.approvedCommit;
				startTransition(() => {
					dispatchVisibleCommit(approvedRevalidationCommit);
				});
				syncHistoryStatePreviousNextUrl(approvedRevalidationCommit.previousNextUrl, approvedRevalidationCommit.action.bfcacheIds);
			} else notifyDiscardedServerActionRevalidation(lifecycleOptions);
		} else if (decision.disposition === "no-commit") notifyDiscardedServerActionRevalidation(lifecycleOptions);
		return resolveSameUrlActionReturnValue(returnValue);
	}
	async function resolveSameUrlActionReturnValue(returnValue) {
		if (returnValue) {
			if (!returnValue.ok) throw await returnValue.data;
			return returnValue.data;
		}
	}
	function attachBrowserRouterState(setter, stateRef) {
		setBrowserRouterState = setter;
		browserRouterStateRef = stateRef;
		markBrowserRouterStateReady();
		return () => {
			if (setBrowserRouterState === setter) setBrowserRouterState = null;
			if (browserRouterStateRef === stateRef) {
				browserRouterStateRef = null;
				browserRouterStateHasCommitted = false;
			}
		};
	}
	return {
		beginNavigation,
		getActiveNavigationId,
		hasBrowserRouterState,
		getBrowserRouterState,
		isCurrentNavigation,
		performHardNavigation,
		waitForBrowserRouterStateReady,
		attachBrowserRouterState,
		beginPendingBrowserRouterState,
		abandonPendingBrowserRouterState,
		finalizeNavigation,
		discardPendingNavigation,
		flushCommittingNavigationUrl,
		restoreHistorySnapshotVisibleState,
		renderNavigationPayload,
		commitSameUrlNavigatePayload,
		hmrReplaceTree,
		drainPrePaintEffects,
		beginNavigationRenderCommit,
		commitNavigationRender,
		clearCommittedNavigationFailureTargets,
		NavigationCommitSignal,
		NavigationHistoryCommit
	};
}
//#endregion
export { clearHardNavigationLoopGuard, createAppBrowserNavigationController, createBasePathStrippedPathAndSearch, createSnapshotPathAndSearch, navigateDocumentDirectly };
