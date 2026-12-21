import { isNonNegativeSafeInteger } from "../utils/number.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { isBfcacheSegmentId } from "./app-bfcache-identity.js";
//#region src/server/app-history-state.ts
const VINEXT_PREVIOUS_NEXT_URL_HISTORY_STATE_KEY = "__vinext_previousNextUrl";
const VINEXT_HISTORY_INDEX_HISTORY_STATE_KEY = "__vinext_historyIndex";
const VINEXT_BFCACHE_IDS_HISTORY_STATE_KEY = "__vinext_bfcacheIds";
const VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY = "__vinext_bfcacheVersion";
const VINEXT_EXTERNAL_HISTORY_STATE_KEY = "__vinext_externalHistoryState";
const VINEXT_TREE_SNAPSHOT_ID_HISTORY_STATE_KEY = "__vinext_treeSnapshotId";
const VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY = "__vinext_treeSnapshotClaimed";
const VINEXT_ACTIVE_ROUTE_PATHS_HISTORY_STATE_KEY = "__vinext_activeRoutePaths";
var HistoryStateSnapshotCache = class {
	#maxEntries;
	#snapshots = /* @__PURE__ */ new Map();
	constructor(options) {
		this.#maxEntries = options.maxEntries;
	}
	clear() {
		this.#snapshots.clear();
	}
	remember(options) {
		if (options.historyIndex === null) return;
		this.#snapshots.delete(options.historyIndex);
		this.#snapshots.set(options.historyIndex, {
			bfcacheVersion: options.bfcacheVersion,
			state: options.state
		});
		if (this.#snapshots.size <= this.#maxEntries) return;
		const oldestIndex = this.#snapshots.keys().next().value;
		if (typeof oldestIndex === "number") this.#snapshots.delete(oldestIndex);
	}
	/** Point every entry that remembered `previous` at `next` instead. */
	replaceState(previous, next) {
		for (const snapshot of this.#snapshots.values()) if (snapshot.state === previous) snapshot.state = next;
	}
	resolveRestore(options) {
		const targetHistoryIndex = readHistoryStateTraversalIndex(options.historyState);
		if (targetHistoryIndex === null) return {
			kind: "skip",
			reason: "missing-history-index",
			targetHistoryIndex
		};
		const snapshot = this.#snapshots.get(targetHistoryIndex);
		if (!snapshot) return {
			kind: "skip",
			reason: "missing-snapshot",
			targetHistoryIndex
		};
		if (options.guarded) return {
			kind: "skip",
			reason: "guarded",
			targetHistoryIndex
		};
		if (snapshot.bfcacheVersion !== options.currentBfcacheVersion) {
			this.#snapshots.delete(targetHistoryIndex);
			return {
				kind: "skip",
				reason: "stale-bfcache-version",
				targetHistoryIndex
			};
		}
		return {
			kind: "restore",
			state: snapshot.state,
			targetHistoryIndex
		};
	}
};
var RestorableClientStateController = class {
	#currentBfcacheVersion;
	#pendingCacheInvalidationGuards = 0;
	#snapshots;
	constructor(options) {
		const initialHistoryBfcacheVersion = readHistoryStateBfcacheVersion(options.initialHistoryState);
		this.#currentBfcacheVersion = initialHistoryBfcacheVersion === null ? 0 : initialHistoryBfcacheVersion + 1;
		this.#snapshots = new HistoryStateSnapshotCache({ maxEntries: options.maxHistoryStateSnapshots });
	}
	get currentBfcacheVersion() {
		return this.#currentBfcacheVersion;
	}
	beginCacheInvalidationGuard() {
		this.#pendingCacheInvalidationGuards += 1;
		let released = false;
		return () => {
			if (released) return;
			released = true;
			this.#pendingCacheInvalidationGuards = Math.max(0, this.#pendingCacheInvalidationGuards - 1);
		};
	}
	isCacheInvalidationGuarded() {
		return this.#pendingCacheInvalidationGuards > 0;
	}
	isCurrentBfcacheVersion(historyState) {
		return isHistoryStateBfcacheVersionCurrent(historyState, this.#currentBfcacheVersion);
	}
	readCurrentBfcacheVersionHistoryIds(historyState) {
		if (this.isCacheInvalidationGuarded()) return null;
		const ids = readHistoryStateBfcacheIds(historyState);
		if (ids === null) return null;
		return this.isCurrentBfcacheVersion(historyState) ? ids : null;
	}
	#invalidateBfcacheIds() {
		this.#currentBfcacheVersion += 1;
	}
	invalidateClientState() {
		this.#snapshots.clear();
		this.#invalidateBfcacheIds();
	}
	rememberHistoryStateSnapshot(options) {
		this.#snapshots.remember({
			bfcacheVersion: this.#currentBfcacheVersion,
			historyIndex: options.historyIndex,
			state: options.state
		});
	}
	replaceHistoryStateSnapshots(previous, next) {
		this.#snapshots.replaceState(previous, next);
	}
	resolveHistoryStateSnapshotRestore(historyState) {
		return this.#snapshots.resolveRestore({
			currentBfcacheVersion: this.#currentBfcacheVersion,
			guarded: this.isCacheInvalidationGuarded(),
			historyState
		});
	}
};
function cloneHistoryState(state) {
	if (!state || typeof state !== "object") return {};
	const nextState = {};
	for (const [key, value] of Object.entries(state)) nextState[key] = value;
	return nextState;
}
function readHistoryStateRecord(state) {
	if (!state || typeof state !== "object" || Array.isArray(state)) return null;
	return state;
}
function createHistoryStateWithPreviousNextUrl(state, previousNextUrl) {
	return createHistoryStateWithNavigationMetadata(state, { previousNextUrl });
}
function createHistoryStateWithNavigationMetadata(state, metadata) {
	const nextState = cloneHistoryState(state);
	const bfcacheIdsWereCleared = metadata.bfcacheIds !== void 0 && (metadata.bfcacheIds === null || Object.keys(metadata.bfcacheIds).length === 0);
	if (metadata.activeRoutePaths !== void 0) {
		if (metadata.activeRoutePaths === null || metadata.activeRoutePaths.length === 0) delete nextState[VINEXT_ACTIVE_ROUTE_PATHS_HISTORY_STATE_KEY];
		else nextState[VINEXT_ACTIVE_ROUTE_PATHS_HISTORY_STATE_KEY] = [...new Set(metadata.activeRoutePaths)];
	}
	if (metadata.previousNextUrl === null) delete nextState[VINEXT_PREVIOUS_NEXT_URL_HISTORY_STATE_KEY];
	else nextState[VINEXT_PREVIOUS_NEXT_URL_HISTORY_STATE_KEY] = metadata.previousNextUrl;
	if (metadata.traversalIndex !== void 0) {
		if (isNonNegativeSafeInteger(metadata.traversalIndex)) nextState[VINEXT_HISTORY_INDEX_HISTORY_STATE_KEY] = metadata.traversalIndex;
		else delete nextState[VINEXT_HISTORY_INDEX_HISTORY_STATE_KEY];
	}
	if (metadata.bfcacheIds !== void 0) {
		if (bfcacheIdsWereCleared) {
			delete nextState[VINEXT_BFCACHE_IDS_HISTORY_STATE_KEY];
			delete nextState[VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY];
		} else nextState[VINEXT_BFCACHE_IDS_HISTORY_STATE_KEY] = { ...metadata.bfcacheIds };
	}
	if (metadata.bfcacheVersion !== void 0) {
		if (bfcacheIdsWereCleared) delete nextState[VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY];
		else if (isNonNegativeSafeInteger(metadata.bfcacheVersion)) nextState[VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY] = metadata.bfcacheVersion;
		else delete nextState[VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY];
	}
	return Object.keys(nextState).length > 0 ? nextState : null;
}
function createExternalHistoryStatePreservingMetadata(callerState, currentHistoryState) {
	const previousNextUrl = readHistoryStatePreviousNextUrl(currentHistoryState);
	const traversalIndex = readHistoryStateTraversalIndex(currentHistoryState);
	const bfcacheIds = readHistoryStateBfcacheIds(currentHistoryState);
	const bfcacheVersion = readHistoryStateBfcacheVersion(currentHistoryState);
	const treeSnapshotId = readHistoryStateTreeSnapshotId(currentHistoryState);
	return {
		...createHistoryStateWithNavigationMetadata(callerState, {
			activeRoutePaths: readHistoryStateActiveRoutePaths(currentHistoryState),
			bfcacheIds,
			bfcacheVersion: bfcacheIds === null ? void 0 : bfcacheVersion,
			previousNextUrl,
			traversalIndex
		}),
		...createExternalHistoryStateMarker(),
		...treeSnapshotId === null ? {} : {
			[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY]: true,
			[VINEXT_TREE_SNAPSHOT_ID_HISTORY_STATE_KEY]: treeSnapshotId
		}
	};
}
function createExternalHistoryStateMarker() {
	return { [VINEXT_EXTERNAL_HISTORY_STATE_KEY]: true };
}
function isExternalHistoryState(state) {
	return readHistoryStateRecord(state)?.[VINEXT_EXTERNAL_HISTORY_STATE_KEY] === true;
}
/**
* Mirrors Next.js' `data?.__NA` guard in its patched History API. Passing a
* previously captured App Router history entry back to pushState/replaceState
* is an internal traversal write, not a new shallow-routing entry. App-owned
* entries always carry a traversal index after bootstrap; externally patched
* entries are distinguished by their explicit external marker.
*/
function isAppOwnedHistoryState(state) {
	return !isExternalHistoryState(state) && readHistoryStateTraversalIndex(state) !== null;
}
function createAppOwnedHistoryState(state) {
	const nextState = cloneHistoryState(state);
	delete nextState[VINEXT_EXTERNAL_HISTORY_STATE_KEY];
	return Object.keys(nextState).length > 0 ? nextState : null;
}
function createHistoryStateWithTreeSnapshotId(state, treeSnapshotId) {
	const nextState = cloneHistoryState(state);
	const previousTreeSnapshotId = readHistoryStateTreeSnapshotId(nextState);
	if (isTreeSnapshotId(treeSnapshotId)) {
		nextState[VINEXT_TREE_SNAPSHOT_ID_HISTORY_STATE_KEY] = treeSnapshotId;
		if (previousTreeSnapshotId !== treeSnapshotId) delete nextState[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY];
	} else {
		delete nextState[VINEXT_TREE_SNAPSHOT_ID_HISTORY_STATE_KEY];
		delete nextState[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY];
	}
	return Object.keys(nextState).length > 0 ? nextState : null;
}
function createHistoryStateWithTreeSnapshotClaim(state, claimed) {
	const nextState = cloneHistoryState(state);
	if (claimed && readHistoryStateTreeSnapshotId(nextState) !== null) nextState[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY] = true;
	else delete nextState[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY];
	return Object.keys(nextState).length > 0 ? nextState : null;
}
function isHistoryStateTreeSnapshotClaimed(state) {
	return readHistoryStateRecord(state)?.[VINEXT_TREE_SNAPSHOT_CLAIMED_HISTORY_STATE_KEY] === true;
}
function clearHistoryStateTreeSnapshotId(state) {
	return createHistoryStateWithTreeSnapshotId(state, null);
}
function readHistoryStateTreeSnapshotId(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_TREE_SNAPSHOT_ID_HISTORY_STATE_KEY];
	return isTreeSnapshotId(value) ? value : null;
}
function isTreeSnapshotId(value) {
	return typeof value === "string" && value.length > 0;
}
function readHistoryStateActiveRoutePaths(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_ACTIVE_ROUTE_PATHS_HISTORY_STATE_KEY];
	if (!Array.isArray(value)) return null;
	const paths = [];
	for (const entry of value) {
		if (typeof entry !== "string" || !entry.startsWith("/") || entry.startsWith("//") || entry.includes("?") || entry.includes("#") || entry.includes("\\") || entry.includes("\0")) return null;
		paths.push(entry);
	}
	return paths.length > 0 ? [...new Set(paths)] : null;
}
function resolveActiveRoutePaths(slotBindings) {
	const paths = /* @__PURE__ */ new Set();
	for (const binding of slotBindings) {
		if (binding.state !== "active" || binding.activeRouteId == null) continue;
		const route = AppElementsWire.parseElementKey(binding.activeRouteId);
		if (route?.kind === "route" && route.interceptionContext === null) paths.add(route.path);
	}
	return [...paths];
}
function readHistoryStatePreviousNextUrl(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_PREVIOUS_NEXT_URL_HISTORY_STATE_KEY];
	return typeof value === "string" ? value : null;
}
function readHistoryStateBfcacheIds(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_BFCACHE_IDS_HISTORY_STATE_KEY];
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const ids = {};
	for (const [key, id] of Object.entries(value)) {
		if (!isBfcacheSegmentId(key) || typeof id !== "string") return null;
		ids[key] = id;
	}
	return ids;
}
function readHistoryStateBfcacheVersion(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_BFCACHE_VERSION_HISTORY_STATE_KEY];
	return isNonNegativeSafeInteger(value) ? value : null;
}
/**
* Whether a history entry's stored bfcache version matches the document's
* current version. A missing/invalid stored version (null) is NEVER current:
* coercing it to 0 would let un-versioned entries (older builds / external
* pushState) pass the gate on a fresh document whose current version is 0,
* defeating the document-scoped stale-id rejection. App-written entries always
* carry an explicit version, so the legitimate first-document path (0 === 0)
* still matches.
*/
function isHistoryStateBfcacheVersionCurrent(state, currentVersion) {
	const version = readHistoryStateBfcacheVersion(state);
	return version !== null && version === currentVersion;
}
function createHashOnlyHistoryStatePreservingNavigationMetadata(state) {
	const previousNextUrl = readHistoryStatePreviousNextUrl(state);
	const bfcacheIds = readHistoryStateBfcacheIds(state);
	const bfcacheVersion = readHistoryStateBfcacheVersion(state);
	const activeRoutePaths = readHistoryStateActiveRoutePaths(state);
	if (previousNextUrl === null && bfcacheIds === null && activeRoutePaths === null) return null;
	return createHistoryStateWithNavigationMetadata(null, {
		activeRoutePaths,
		bfcacheIds,
		bfcacheVersion: bfcacheIds === null ? void 0 : bfcacheVersion,
		previousNextUrl
	});
}
function readHistoryStateTraversalIndex(state) {
	const value = readHistoryStateRecord(state)?.[VINEXT_HISTORY_INDEX_HISTORY_STATE_KEY];
	return isNonNegativeSafeInteger(value) ? value : null;
}
function resolveHistoryTraversalIntent(options) {
	const targetHistoryIndex = readHistoryStateTraversalIndex(options.historyState);
	let direction = "unknown";
	if (options.currentHistoryIndex !== null && targetHistoryIndex !== null) {
		if (targetHistoryIndex < options.currentHistoryIndex) direction = "back";
		else if (targetHistoryIndex > options.currentHistoryIndex) direction = "forward";
	}
	return {
		direction,
		historyState: options.historyState,
		targetHistoryIndex
	};
}
//#endregion
export { HistoryStateSnapshotCache, RestorableClientStateController, clearHistoryStateTreeSnapshotId, createAppOwnedHistoryState, createExternalHistoryStatePreservingMetadata, createHashOnlyHistoryStatePreservingNavigationMetadata, createHistoryStateWithNavigationMetadata, createHistoryStateWithPreviousNextUrl, createHistoryStateWithTreeSnapshotClaim, createHistoryStateWithTreeSnapshotId, isAppOwnedHistoryState, isExternalHistoryState, isHistoryStateBfcacheVersionCurrent, isHistoryStateTreeSnapshotClaimed, readHistoryStateActiveRoutePaths, readHistoryStateBfcacheIds, readHistoryStateBfcacheVersion, readHistoryStatePreviousNextUrl, readHistoryStateTraversalIndex, readHistoryStateTreeSnapshotId, resolveActiveRoutePaths, resolveHistoryTraversalIntent };
