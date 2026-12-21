import { RestorableClientStateController, clearHistoryStateTreeSnapshotId, createAppOwnedHistoryState, createExternalHistoryStatePreservingMetadata, createHistoryStateWithNavigationMetadata, createHistoryStateWithTreeSnapshotClaim, createHistoryStateWithTreeSnapshotId, isExternalHistoryState, isHistoryStateTreeSnapshotClaimed, readHistoryStateActiveRoutePaths, readHistoryStateBfcacheIds, readHistoryStatePreviousNextUrl, readHistoryStateTraversalIndex, readHistoryStateTreeSnapshotId, resolveHistoryTraversalIntent } from "./app-history-state.js";
//#region src/server/app-browser-history-controller.ts
function createCanonicalBrowserHistoryHref(href) {
	const url = new URL(href);
	return `${url.pathname}${url.search}${url.hash}`;
}
function stripVinextScrollState(state) {
	if (!state || typeof state !== "object") return state;
	const nextState = {};
	for (const [key, value] of Object.entries(state)) {
		if (key === "__vinext_scrollX" || key === "__vinext_scrollY") continue;
		nextState[key] = value;
	}
	return Object.keys(nextState).length > 0 ? nextState : null;
}
/**
* Owns App Router browser-history metadata and traversal bookkeeping behind a
* typed seam: traversal index allocation/commit, push/replace/traverse/hash-only
* history-state writes, BFCache epoch/snapshot invalidation through
* `RestorableClientStateController`, and restorable-snapshot candidate
* resolution.
*
* Ownership boundary: this is not a second router or visible-state authority. It
* resolves history facts and delegates visible restoration through an injected
* approved-commit callback. It never sets router state directly, never imports
* `applyApprovedVisibleCommit()`, and never bypasses the `ApprovedVisibleCommit`
* boundary owned by `AppBrowserNavigationController`.
*/
var AppBrowserHistoryController = class {
	#restorableClientState;
	#treeSnapshots = /* @__PURE__ */ new Map();
	#treeSnapshotClaimCounts = /* @__PURE__ */ new Map();
	#treeSnapshotClaimByHistoryIndex = /* @__PURE__ */ new Map();
	#treeSnapshotIdPrefix = createDocumentTreeSnapshotIdPrefix();
	#readHistoryState;
	#readCurrentHref;
	#pushHistoryState;
	#replaceHistoryState;
	#readVisibleNavigationMetadata;
	#currentHistoryTraversalIndex;
	#nextHistoryTraversalIndex;
	#currentTreeSnapshotId = null;
	#nextTreeSnapshotId = 0;
	#treeSnapshotIdPendingFreshState = null;
	#historyIndicesAwaitingTreeSnapshot = /* @__PURE__ */ new Set();
	#treeSnapshotPending = true;
	#historyIndexAwaitingTreeClaim = null;
	constructor(deps) {
		this.#readHistoryState = deps.readHistoryState;
		this.#readCurrentHref = deps.readCurrentHref;
		this.#pushHistoryState = deps.pushHistoryState;
		this.#replaceHistoryState = deps.replaceHistoryState;
		this.#readVisibleNavigationMetadata = deps.readVisibleNavigationMetadata;
		this.#restorableClientState = new RestorableClientStateController({
			initialHistoryState: deps.initialHistoryState,
			maxHistoryStateSnapshots: deps.maxHistoryStateSnapshots
		});
		this.#currentHistoryTraversalIndex = readHistoryStateTraversalIndex(deps.initialHistoryState) ?? 0;
		this.#nextHistoryTraversalIndex = this.#currentHistoryTraversalIndex;
	}
	get currentHistoryTraversalIndex() {
		return this.#currentHistoryTraversalIndex;
	}
	allocateNavigationHistoryTraversalIndex(historyUpdateMode) {
		switch (historyUpdateMode) {
			case "push": return this.#nextHistoryTraversalIndex + 1;
			case "replace": return this.#currentHistoryTraversalIndex;
			case void 0: return null;
			default: throw new Error("[vinext] Unknown history update mode: " + String(historyUpdateMode));
		}
	}
	commitHistoryTraversalIndex(index) {
		this.#currentHistoryTraversalIndex = index;
		if (index !== null) this.#nextHistoryTraversalIndex = Math.max(this.#nextHistoryTraversalIndex, index);
	}
	commitTraversalIndexFromHistoryState(historyState) {
		this.commitHistoryTraversalIndex(readHistoryStateTraversalIndex(historyState));
	}
	resolveTraversalIntent(historyState) {
		return resolveHistoryTraversalIntent({
			currentHistoryIndex: this.#currentHistoryTraversalIndex,
			historyState
		});
	}
	readCurrentBfcacheVersionHistoryIds(historyState) {
		return this.#restorableClientState.readCurrentBfcacheVersionHistoryIds(historyState);
	}
	isCacheInvalidationGuarded() {
		return this.#restorableClientState.isCacheInvalidationGuarded();
	}
	isCurrentBfcacheVersion(historyState) {
		return this.#restorableClientState.isCurrentBfcacheVersion(historyState);
	}
	beginCacheInvalidationGuard() {
		return this.#restorableClientState.beginCacheInvalidationGuard();
	}
	invalidateRestorableClientState() {
		this.#restorableClientState.invalidateClientState();
		const historyTreeSnapshotId = readHistoryStateTreeSnapshotId(this.#readHistoryState());
		this.#treeSnapshotIdPendingFreshState = historyTreeSnapshotId !== null && this.#treeSnapshots.has(historyTreeSnapshotId) ? historyTreeSnapshotId : null;
	}
	rememberHistoryStateSnapshot(state) {
		const previousState = this.readCurrentTreeSnapshot();
		const previousOperation = previousState?.activeOperation;
		if (previousState && previousOperation?.navigationCommitKind === "detached" && state.activeOperation?.navigationCommitKind === "authoritative" && state.activeOperation.navigationId === previousOperation.navigationId) this.#restorableClientState.replaceHistoryStateSnapshots(previousState, state);
		for (const historyIndex of this.#historyIndicesAwaitingTreeSnapshot) this.#restorableClientState.rememberHistoryStateSnapshot({
			historyIndex,
			state
		});
		this.#historyIndicesAwaitingTreeSnapshot.clear();
		this.#restorableClientState.rememberHistoryStateSnapshot({
			historyIndex: this.#currentHistoryTraversalIndex,
			state
		});
		this.#treeSnapshotPending = false;
		const historyTreeSnapshotId = readHistoryStateTreeSnapshotId(this.#readHistoryState());
		const treeSnapshotId = historyTreeSnapshotId !== null && this.#treeSnapshots.has(historyTreeSnapshotId) && (historyTreeSnapshotId === this.#treeSnapshotIdPendingFreshState || this.#treeSnapshotClaimCounts.has(historyTreeSnapshotId)) ? historyTreeSnapshotId : `${this.#treeSnapshotIdPrefix}:${this.#nextTreeSnapshotId++}`;
		this.#treeSnapshotIdPendingFreshState = null;
		const previousTreeSnapshotId = this.#currentTreeSnapshotId;
		this.#currentTreeSnapshotId = treeSnapshotId;
		this.#treeSnapshots.set(treeSnapshotId, state);
		const claimingHistoryIndex = this.#historyIndexAwaitingTreeClaim;
		this.#historyIndexAwaitingTreeClaim = null;
		const claimsTree = claimingHistoryIndex !== null && claimingHistoryIndex === this.#currentHistoryTraversalIndex && claimingHistoryIndex === readHistoryStateTraversalIndex(this.#readHistoryState());
		if (claimsTree) this.#claimTreeSnapshotAtHistoryIndex(claimingHistoryIndex, treeSnapshotId);
		if (previousTreeSnapshotId !== null && previousTreeSnapshotId !== treeSnapshotId && !this.#treeSnapshotClaimCounts.has(previousTreeSnapshotId)) this.#treeSnapshots.delete(previousTreeSnapshotId);
		if (claimsTree) this.#replaceHistoryState(createHistoryStateWithTreeSnapshotClaim(createHistoryStateWithTreeSnapshotId(this.#readHistoryState(), treeSnapshotId), true));
		else if (historyTreeSnapshotId !== treeSnapshotId) this.#replaceHistoryState(createHistoryStateWithTreeSnapshotId(this.#readHistoryState(), treeSnapshotId));
	}
	/** The router state of the most recently committed render, if any. */
	readCurrentTreeSnapshot() {
		if (this.#currentTreeSnapshotId === null) return null;
		return this.#treeSnapshots.get(this.#currentTreeSnapshotId) ?? null;
	}
	isCurrentExternalHistoryTree(historyState) {
		const treeSnapshotId = readHistoryStateTreeSnapshotId(historyState);
		return treeSnapshotId !== null && treeSnapshotId === this.#currentTreeSnapshotId;
	}
	/** Records the raw/hash history entry that now claims the live tree. */
	claimCurrentHistoryTreeSnapshot(historyUpdateMode, previousHistoryState) {
		let historyState = this.#readHistoryState();
		const treeSnapshotId = readHistoryStateTreeSnapshotId(historyState);
		if (treeSnapshotId === null || !this.#treeSnapshots.has(treeSnapshotId)) {
			if (historyUpdateMode === "push") {
				const previousHistoryIndex = readHistoryStateTraversalIndex(previousHistoryState);
				if (previousHistoryIndex !== null && this.#treeSnapshotPending) this.#historyIndicesAwaitingTreeSnapshot.add(previousHistoryIndex);
				this.#releaseForwardTreeSnapshotClaims();
				const historyIndex = this.#nextHistoryTraversalIndex + 1;
				this.#replaceHistoryState(createHistoryStateWithNavigationMetadata(historyState, {
					previousNextUrl: readHistoryStatePreviousNextUrl(historyState),
					traversalIndex: historyIndex
				}));
				this.commitHistoryTraversalIndex(historyIndex);
				this.#historyIndexAwaitingTreeClaim = this.#treeSnapshotPending ? historyIndex : null;
			}
			return;
		}
		let historyIndex;
		if (historyUpdateMode === "push") {
			this.#releaseForwardTreeSnapshotClaims();
			historyIndex = this.#nextHistoryTraversalIndex + 1;
		} else historyIndex = readHistoryStateTraversalIndex(previousHistoryState) ?? this.#currentHistoryTraversalIndex;
		if (historyIndex === null) return;
		historyState = createHistoryStateWithTreeSnapshotClaim(createHistoryStateWithNavigationMetadata(historyState, {
			previousNextUrl: readHistoryStatePreviousNextUrl(historyState),
			traversalIndex: historyIndex
		}), true);
		this.#replaceHistoryState(historyState);
		this.#claimTreeSnapshotAtHistoryIndex(historyIndex, treeSnapshotId);
		this.commitHistoryTraversalIndex(historyIndex);
	}
	/**
	* Applies only the claim cleanup caused by a successful raw History API write
	* whose caller state is already app-owned. The browser write intentionally
	* bypasses external-tree claiming (matching Next.js' `data?.__NA` path), but
	* it still overwrites or truncates entries that may own retained snapshots.
	* Every cleanup operation is idempotent so duplicate runtime delivery is safe.
	*/
	commitAppOwnedHistoryStateWrite(historyUpdateMode, previousHistoryState) {
		if (historyUpdateMode === "push") {
			this.#releaseForwardTreeSnapshotClaims();
			return;
		}
		if (!isExternalHistoryState(previousHistoryState) && !isHistoryStateTreeSnapshotClaimed(previousHistoryState)) return;
		const previousHistoryIndex = readHistoryStateTraversalIndex(previousHistoryState) ?? this.#currentHistoryTraversalIndex;
		if (previousHistoryIndex !== null) this.#releaseTreeSnapshotClaimAtHistoryIndex(previousHistoryIndex);
	}
	#claimTreeSnapshotAtHistoryIndex(historyIndex, treeSnapshotId) {
		const previousTreeSnapshotId = this.#treeSnapshotClaimByHistoryIndex.get(historyIndex);
		if (previousTreeSnapshotId === treeSnapshotId) return;
		if (previousTreeSnapshotId !== void 0) this.#releaseTreeSnapshotClaim(previousTreeSnapshotId);
		this.#treeSnapshotClaimByHistoryIndex.set(historyIndex, treeSnapshotId);
		this.#treeSnapshotClaimCounts.set(treeSnapshotId, (this.#treeSnapshotClaimCounts.get(treeSnapshotId) ?? 0) + 1);
	}
	#releaseTreeSnapshotClaimAtHistoryIndex(historyIndex) {
		const treeSnapshotId = this.#treeSnapshotClaimByHistoryIndex.get(historyIndex);
		if (treeSnapshotId === void 0) return;
		this.#treeSnapshotClaimByHistoryIndex.delete(historyIndex);
		this.#releaseTreeSnapshotClaim(treeSnapshotId);
	}
	#releaseForwardTreeSnapshotClaims() {
		const currentHistoryIndex = this.#currentHistoryTraversalIndex;
		if (currentHistoryIndex === null) return;
		for (const historyIndex of this.#treeSnapshotClaimByHistoryIndex.keys()) if (historyIndex > currentHistoryIndex) this.#releaseTreeSnapshotClaimAtHistoryIndex(historyIndex);
	}
	#releaseTreeSnapshotClaim(treeSnapshotId) {
		const claimCount = this.#treeSnapshotClaimCounts.get(treeSnapshotId);
		if (claimCount === void 0) return;
		if (claimCount > 1) {
			this.#treeSnapshotClaimCounts.set(treeSnapshotId, claimCount - 1);
			return;
		}
		this.#treeSnapshotClaimCounts.delete(treeSnapshotId);
		if (treeSnapshotId !== this.#currentTreeSnapshotId) this.#treeSnapshots.delete(treeSnapshotId);
	}
	commitHashOnlyNavigation(href, historyUpdateMode, scroll) {
		const navigationHistoryIndex = this.allocateNavigationHistoryTraversalIndex(historyUpdateMode);
		const historyState = this.#readHistoryState();
		const visible = this.#readVisibleNavigationMetadata();
		const previousNextUrl = visible ? visible.previousNextUrl : readHistoryStatePreviousNextUrl(historyState);
		const bfcacheIds = visible ? visible.bfcacheIds : this.#restorableClientState.readCurrentBfcacheVersionHistoryIds(historyState);
		const activeRoutePaths = visible ? visible.activeRoutePaths : readHistoryStateActiveRoutePaths(historyState);
		const nextHistoryState = createHistoryStateWithTreeSnapshotClaim(createHistoryStateWithNavigationMetadata(this.#createHashOnlyNavigationBaseHistoryState(historyUpdateMode, scroll), {
			activeRoutePaths,
			bfcacheIds,
			bfcacheVersion: bfcacheIds === null ? void 0 : this.#restorableClientState.currentBfcacheVersion,
			previousNextUrl,
			traversalIndex: navigationHistoryIndex
		}), true);
		const historyIndex = this.#writeNavigationHistoryState(historyUpdateMode, nextHistoryState, href, navigationHistoryIndex, false);
		const treeSnapshotId = readHistoryStateTreeSnapshotId(nextHistoryState);
		if (historyIndex !== null && treeSnapshotId !== null) this.#claimTreeSnapshotAtHistoryIndex(historyIndex, treeSnapshotId);
	}
	/**
	* Writes an app-owned push or replace entry and returns the traversal index
	* it landed at. A history wrapper installed after boot can make its own
	* writes before forwarding this one. When those moved the indices, the index
	* is assigned as the write lands: a push goes after them, and a replace takes
	* the index of the entry it actually overwrites. The index is committed as
	* soon as the write succeeds, so a push the wrapper makes after forwarding
	* goes after it.
	*/
	#writeNavigationHistoryState(historyUpdateMode, state, href, allocatedIndex, rendersTree) {
		const allocatedCurrentIndex = this.#currentHistoryTraversalIndex;
		const allocatedNextIndex = this.#nextHistoryTraversalIndex;
		const releaseClaims = (overwrittenHistoryState) => {
			if (historyUpdateMode === "push") {
				this.#releaseForwardTreeSnapshotClaims();
				return;
			}
			if (!rendersTree) return;
			const overwrittenIndex = readHistoryStateTraversalIndex(overwrittenHistoryState) ?? this.#currentHistoryTraversalIndex;
			if (overwrittenIndex !== null) this.#releaseTreeSnapshotClaimAtHistoryIndex(overwrittenIndex);
		};
		let landedIndex;
		let landingStarted = false;
		const land = (data) => {
			landingStarted = true;
			const index = this.#currentHistoryTraversalIndex !== allocatedCurrentIndex || this.#nextHistoryTraversalIndex !== allocatedNextIndex ? this.allocateNavigationHistoryTraversalIndex(historyUpdateMode) : allocatedIndex;
			const overwrittenHistoryState = this.#readHistoryState();
			return {
				data: index === allocatedIndex ? data : createHistoryStateWithNavigationMetadata(data, {
					previousNextUrl: readHistoryStatePreviousNextUrl(data),
					traversalIndex: index
				}),
				commit: () => {
					releaseClaims(overwrittenHistoryState);
					if (rendersTree) this.#treeSnapshotPending = true;
					landedIndex = index;
					this.commitHistoryTraversalIndex(index);
				}
			};
		};
		const historyStateBeforeWrite = this.#readHistoryState();
		if (historyUpdateMode === "push") this.#pushHistoryState(state, href, land);
		else this.#replaceHistoryState(state, href, land);
		if (landedIndex !== void 0) return landedIndex;
		if (landingStarted) return null;
		releaseClaims(historyStateBeforeWrite);
		if (rendersTree) this.#treeSnapshotPending = true;
		this.commitHistoryTraversalIndex(allocatedIndex);
		return allocatedIndex;
	}
	#createHashOnlyNavigationBaseHistoryState(historyUpdateMode, scroll) {
		const historyState = this.#readHistoryState();
		if (historyUpdateMode !== "replace") {
			const treeState = createHistoryStateWithTreeSnapshotId(null, readHistoryStateTreeSnapshotId(historyState));
			return isExternalHistoryState(historyState) ? createExternalHistoryStatePreservingMetadata(treeState, historyState) : treeState;
		}
		return scroll ? stripVinextScrollState(historyState) : historyState;
	}
	/**
	* Writes the history entry for an approved push/replace/traverse commit and
	* advances the traversal index. `stageClientParams` runs at the exact point it
	* ran inline in the browser-entry commit effect so client-param staging stays
	* ordered relative to the history write. Mirrors Next.js committing tree state
	* into the history entry during the navigation commit.
	*/
	commitNavigationHistory(options) {
		const currentHref = this.#readCurrentHref();
		const currentHistoryState = this.#readHistoryState();
		const origin = new URL(currentHref).origin;
		const targetHref = new URL(options.href, origin).href;
		const preserveExistingState = options.historyUpdateMode === "replace";
		const replacesClaimedOrExternalTree = preserveExistingState && (isExternalHistoryState(currentHistoryState) || isHistoryStateTreeSnapshotClaimed(currentHistoryState));
		const navigationHistoryIndex = options.targetHistoryIndex !== void 0 ? options.targetHistoryIndex : this.allocateNavigationHistoryTraversalIndex(options.historyUpdateMode);
		const historyState = clearHistoryStateTreeSnapshotId(createAppOwnedHistoryState(createHistoryStateWithNavigationMetadata(preserveExistingState ? currentHistoryState : null, {
			activeRoutePaths: options.activeRoutePaths,
			bfcacheIds: options.bfcacheIds,
			bfcacheVersion: this.#restorableClientState.currentBfcacheVersion,
			previousNextUrl: options.previousNextUrl,
			traversalIndex: navigationHistoryIndex
		})));
		let wroteHistoryState = false;
		if (options.historyUpdateMode === "replace" && (currentHref !== targetHref || replacesClaimedOrExternalTree)) {
			options.stageClientParams();
			this.#writeNavigationHistoryState("replace", historyState, options.href, navigationHistoryIndex, true);
			wroteHistoryState = true;
		} else if (options.historyUpdateMode === "push" && currentHref !== targetHref) {
			options.stageClientParams();
			this.#writeNavigationHistoryState("push", historyState, options.href, navigationHistoryIndex, true);
			wroteHistoryState = true;
		}
		if (!wroteHistoryState) {
			this.#treeSnapshotPending = true;
			this.syncCurrentHistoryStatePreviousNextUrl(options.previousNextUrl, options.bfcacheIds, options.activeRoutePaths);
			options.stageClientParams();
			if (options.targetHistoryIndex !== void 0) this.commitHistoryTraversalIndex(options.targetHistoryIndex);
		}
	}
	syncCurrentHistoryStatePreviousNextUrl(previousNextUrl, bfcacheIds, activeRoutePaths) {
		if (this.#isHistoryStateNavigationMetadataInSync(this.#readHistoryState(), previousNextUrl, bfcacheIds, activeRoutePaths)) return;
		const nextHistoryState = createHistoryStateWithNavigationMetadata(this.#readHistoryState(), {
			activeRoutePaths,
			bfcacheIds,
			bfcacheVersion: bfcacheIds === void 0 ? void 0 : this.#restorableClientState.currentBfcacheVersion,
			previousNextUrl
		});
		this.#replaceHistoryState(nextHistoryState);
		if (this.#isHistoryStateNavigationMetadataInSync(this.#readHistoryState(), previousNextUrl, bfcacheIds, activeRoutePaths)) return;
		this.#replaceHistoryState(nextHistoryState);
	}
	#isHistoryStateNavigationMetadataInSync(state, previousNextUrl, bfcacheIds, activeRoutePaths) {
		return readHistoryStatePreviousNextUrl(state) === previousNextUrl && (activeRoutePaths === void 0 || areStringArraysEqual(readHistoryStateActiveRoutePaths(state), activeRoutePaths)) && (bfcacheIds === void 0 || areBfcacheIdMapsEqual(readHistoryStateBfcacheIds(state), bfcacheIds) && this.#restorableClientState.isCurrentBfcacheVersion(state));
	}
	/** Initial history write performed before hydration starts. */
	writeBootstrapHistoryMetadata() {
		this.#replaceHistoryState(clearHistoryStateTreeSnapshotId(createAppOwnedHistoryState(createHistoryStateWithNavigationMetadata(this.#readHistoryState(), {
			previousNextUrl: null,
			traversalIndex: this.#currentHistoryTraversalIndex
		}))), createCanonicalBrowserHistoryHref(this.#readCurrentHref()));
	}
	/** History write performed on the first committed (hydrated) render. */
	writeHydratedHistoryMetadata(options) {
		this.#replaceHistoryState(createAppOwnedHistoryState(createHistoryStateWithNavigationMetadata(this.#readHistoryState(), {
			activeRoutePaths: options.activeRoutePaths,
			bfcacheIds: options.bfcacheIds,
			bfcacheVersion: this.#restorableClientState.currentBfcacheVersion,
			previousNextUrl: options.previousNextUrl,
			traversalIndex: this.#currentHistoryTraversalIndex
		})));
	}
	/**
	* Resolves a restorable snapshot candidate for the given history entry and
	* commits the traversal index after, and only after, the injected
	* approved-visible-restore callback succeeds. The traversal-index commit and
	* client-param staging run inside `beforeCommit`, which the
	* `AppBrowserNavigationController` invokes only once the `ApprovedVisibleCommit`
	* is approved. Returns false when no snapshot is restorable or the restore is
	* not approved.
	*/
	restoreHistorySnapshot(options) {
		const restoreTreeSnapshot = () => {
			const treeSnapshotId = readHistoryStateTreeSnapshotId(options.historyState);
			const state = treeSnapshotId === null ? void 0 : this.#treeSnapshots.get(treeSnapshotId);
			if (!state) return false;
			return options.approveVisibleRestore({
				state,
				beforeCommit: () => {
					this.commitTraversalIndexFromHistoryState(options.historyState);
					this.#treeSnapshotPending = true;
					options.stageClientParams(state.navigationSnapshot.params);
				}
			});
		};
		if (options.preferExternalSnapshot) return restoreTreeSnapshot();
		const decision = this.#restorableClientState.resolveHistoryStateSnapshotRestore(options.historyState);
		if (decision.kind === "skip") return restoreTreeSnapshot();
		return options.approveVisibleRestore({
			state: decision.state,
			beforeCommit: () => {
				this.commitHistoryTraversalIndex(decision.targetHistoryIndex);
				this.#treeSnapshotPending = true;
				options.stageClientParams(decision.state.navigationSnapshot.params);
			}
		});
	}
};
function createDocumentTreeSnapshotIdPrefix() {
	const bytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(8));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function areStringArraysEqual(a, b) {
	if (a === b) return true;
	if (a === null || b === null || a.length !== b.length) return false;
	return a.every((value, index) => b[index] === value);
}
function areBfcacheIdMapsEqual(a, b) {
	if (a === b) return true;
	if (a === null || b === null) return false;
	const aEntries = Object.entries(a);
	const bEntries = Object.entries(b);
	if (aEntries.length !== bEntries.length) return false;
	return aEntries.every(([key, value]) => b[key] === value);
}
//#endregion
export { AppBrowserHistoryController, createCanonicalBrowserHistoryHref };
