import { TraverseDirection } from "./navigation-planner.js";
//#region src/server/app-history-state.d.ts
type HistoryStateRecord = {
  [key: string]: unknown;
};
export type BfcacheIdMap = Readonly<Record<string, string>>;
export type HistoryTraversalIntent = {
  direction: TraverseDirection;
  historyState: unknown;
  targetHistoryIndex: number | null;
};
type HistoryStateSnapshotRestoreDecision<TState> = {
  kind: "restore";
  state: TState;
  targetHistoryIndex: number;
} | {
  kind: "skip";
  reason: "guarded" | "missing-history-index" | "missing-snapshot" | "stale-bfcache-version";
  targetHistoryIndex: number | null;
};
export declare class HistoryStateSnapshotCache<TState> {
  #private;
  constructor(options: {
    maxEntries: number;
  });
  clear(): void;
  remember(options: {
    bfcacheVersion: number;
    historyIndex: number | null;
    state: TState;
  }): void;
  /** Point every entry that remembered `previous` at `next` instead. */
  replaceState(previous: TState, next: TState): void;
  resolveRestore(options: {
    currentBfcacheVersion: number;
    guarded: boolean;
    historyState: unknown;
  }): HistoryStateSnapshotRestoreDecision<TState>;
}
export declare class RestorableClientStateController<TState> {
  #private;
  constructor(options: {
    initialHistoryState: unknown;
    maxHistoryStateSnapshots: number;
  });
  get currentBfcacheVersion(): number;
  beginCacheInvalidationGuard(): () => void;
  isCacheInvalidationGuarded(): boolean;
  isCurrentBfcacheVersion(historyState: unknown): boolean;
  readCurrentBfcacheVersionHistoryIds(historyState: unknown): BfcacheIdMap | null;
  invalidateClientState(): void;
  rememberHistoryStateSnapshot(options: {
    historyIndex: number | null;
    state: TState;
  }): void;
  replaceHistoryStateSnapshots(previous: TState, next: TState): void;
  resolveHistoryStateSnapshotRestore(historyState: unknown): HistoryStateSnapshotRestoreDecision<TState>;
}
export declare function createHistoryStateWithPreviousNextUrl(state: unknown, previousNextUrl: string | null): HistoryStateRecord | null;
export declare function createHistoryStateWithNavigationMetadata(state: unknown, metadata: {
  activeRoutePaths?: readonly string[] | null;
  bfcacheIds?: BfcacheIdMap | null;
  bfcacheVersion?: number | null;
  previousNextUrl: string | null;
  traversalIndex?: number | null;
}): HistoryStateRecord | null;
export declare function createExternalHistoryStatePreservingMetadata(callerState: unknown, currentHistoryState: unknown): unknown;
export declare function isExternalHistoryState(state: unknown): boolean;
/**
 * Mirrors Next.js' `data?.__NA` guard in its patched History API. Passing a
 * previously captured App Router history entry back to pushState/replaceState
 * is an internal traversal write, not a new shallow-routing entry. App-owned
 * entries always carry a traversal index after bootstrap; externally patched
 * entries are distinguished by their explicit external marker.
 */
export declare function isAppOwnedHistoryState(state: unknown): boolean;
export declare function createAppOwnedHistoryState(state: unknown): unknown;
export declare function createHistoryStateWithTreeSnapshotId(state: unknown, treeSnapshotId: string | null): unknown;
export declare function createHistoryStateWithTreeSnapshotClaim(state: unknown, claimed: boolean): unknown;
export declare function isHistoryStateTreeSnapshotClaimed(state: unknown): boolean;
export declare function clearHistoryStateTreeSnapshotId(state: unknown): unknown;
export declare function readHistoryStateTreeSnapshotId(state: unknown): string | null;
export declare function readHistoryStateActiveRoutePaths(state: unknown): readonly string[] | null;
export declare function resolveActiveRoutePaths(slotBindings: readonly {
  activeRouteId?: string | null;
  state: string;
}[]): string[];
export declare function readHistoryStatePreviousNextUrl(state: unknown): string | null;
export declare function readHistoryStateBfcacheIds(state: unknown): BfcacheIdMap | null;
export declare function readHistoryStateBfcacheVersion(state: unknown): number | null;
/**
 * Whether a history entry's stored bfcache version matches the document's
 * current version. A missing/invalid stored version (null) is NEVER current:
 * coercing it to 0 would let un-versioned entries (older builds / external
 * pushState) pass the gate on a fresh document whose current version is 0,
 * defeating the document-scoped stale-id rejection. App-written entries always
 * carry an explicit version, so the legitimate first-document path (0 === 0)
 * still matches.
 */
export declare function isHistoryStateBfcacheVersionCurrent(state: unknown, currentVersion: number): boolean;
export declare function createHashOnlyHistoryStatePreservingNavigationMetadata(state: unknown): unknown;
export declare function readHistoryStateTraversalIndex(state: unknown): number | null;
export declare function resolveHistoryTraversalIntent(options: {
  currentHistoryIndex: number | null;
  historyState: unknown;
}): HistoryTraversalIntent;
//#endregion