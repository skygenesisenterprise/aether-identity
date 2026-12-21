import { BrowserRouteManifest } from "../routing/browser-route-manifest.js";
import { AppRouterScrollIntent } from "../shims/app-router-scroll-state.js";
import { ClientNavigationRenderSnapshot, commitClientNavigationState, createSnapshotPathAndSearch } from "../shims/navigation.js";
import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { NavigationRuntimeVisibleCommitMode } from "../client/navigation-runtime.js";
import { OperationLane } from "./operation-token.js";
import { ServerActionRevalidationKind } from "./app-browser-action-result.js";
import { AppNavigationPayloadOrigin, AppRouterState } from "./app-browser-state.js";
import { Dispatch, ReactNode } from "react";
//#region src/server/app-browser-navigation-controller.d.ts
export type HistoryUpdateMode = "push" | "replace";
export type PendingBrowserRouterState = {
  promise: Promise<AppRouterState>;
  resolve: (state: AppRouterState) => void;
  settled: boolean;
};
export type NavigationPayloadOutcome = "committed" | "no-commit" | "hard-navigate";
type HardNavigationMode = "assign" | "replace";
type BrowserNavigationCommitEffect = {
  writeHistory(options: {
    keepCurrentUrl: boolean;
  }): void;
  publish(options: {
    releaseSnapshot: boolean;
  }): void;
};
type BrowserNavigationCommitEffectFactory = (options: {
  activeRoutePaths: readonly string[];
  bfcacheIds: Readonly<Record<string, string>>;
  href: string;
  historyUpdateMode: HistoryUpdateMode | undefined;
  navId: number;
  params: Record<string, string | string[]>;
  previousNextUrl: string | null;
  targetHistoryIndex?: number | null;
}) => BrowserNavigationCommitEffect;
type BrowserRouterStateRef = {
  current: AppRouterState;
};
type SameUrlServerActionLifecycleOptions = {
  onDiscardedRevalidation?: () => void;
  revalidation?: ServerActionRevalidationKind;
  startedNavigationId?: number;
  targetHref?: string;
};
type BrowserNavigationControllerDeps = {
  basePath?: string;
  commitClientNavigationState?: typeof commitClientNavigationState;
  navigateDocument?: (href: string, mode: HardNavigationMode) => void;
  performHardNavigation?: (href: string, mode?: HardNavigationMode) => boolean;
  getRouteManifest?: () => BrowserRouteManifest | null;
  loadRouteManifest?: () => Promise<boolean> | null;
  syncHistoryStatePreviousNextUrl?: (previousNextUrl: string | null, bfcacheIds?: Readonly<Record<string, string>> | null) => void;
};
type BrowserNavigationPayloadOptions = {
  actionType: "navigate" | "replace" | "traverse";
  createNavigationCommitEffect: BrowserNavigationCommitEffectFactory;
  historyUpdateMode: HistoryUpdateMode | undefined;
  navigationCommitKind?: "authoritative" | "detached";
  navigationInitiationState: AppRouterState;
  navigationResponseCompletion?: Promise<unknown>;
  navigationSnapshot: ClientNavigationRenderSnapshot;
  navId: number;
  nextElements: Promise<AppElements> | AppElements;
  onCommittedState?: (state: AppRouterState) => void;
  operationLane: OperationLane;
  params: Record<string, string | string[]>;
  payloadOrigin: AppNavigationPayloadOrigin;
  pendingRouterState: PendingBrowserRouterState | null;
  previousNextUrl: string | null;
  restoredBfcacheIds?: Readonly<Record<string, string>> | null;
  reuseCurrentBfcacheIds?: boolean;
  scrollIntent?: AppRouterScrollIntent | null;
  targetHistoryIndex?: number | null;
  targetHref: string;
  visibleCommitMode?: NavigationRuntimeVisibleCommitMode;
};
type BrowserNavigationController = {
  beginNavigation(): number;
  getActiveNavigationId(): number;
  hasBrowserRouterState(): boolean;
  getBrowserRouterState(): AppRouterState;
  isCurrentNavigation(navId: number): boolean;
  performHardNavigation(href: string, mode?: HardNavigationMode): boolean;
  waitForBrowserRouterStateReady(): Promise<void>;
  attachBrowserRouterState(setter: Dispatch<AppRouterState | Promise<AppRouterState>>, stateRef: BrowserRouterStateRef): () => void;
  beginPendingBrowserRouterState(): PendingBrowserRouterState;
  abandonPendingBrowserRouterState(pending: PendingBrowserRouterState | null | undefined): void;
  finalizeNavigation(navId: number, pending: PendingBrowserRouterState | null | undefined): void;
  discardPendingNavigation(visibleState: AppRouterState | null): boolean;
  flushCommittingNavigationUrl(): void;
  restoreHistorySnapshotVisibleState(options: {
    restoreCopiedExternalHistoryEntry?: boolean;
    beforeCommit?: () => void;
    navId: number;
    state: AppRouterState;
    targetHref: string;
  }): boolean;
  renderNavigationPayload(options: BrowserNavigationPayloadOptions): Promise<NavigationPayloadOutcome>;
  commitSameUrlNavigatePayload(nextElements: Promise<AppElements>, navigationSnapshot: ClientNavigationRenderSnapshot, returnValue?: {
    ok: boolean;
    data: unknown;
  }, actionInitiationState?: AppRouterState, lifecycleOptions?: SameUrlServerActionLifecycleOptions): Promise<unknown>;
  hmrReplaceTree(nextElements: Promise<AppElements>, navigationSnapshot: ClientNavigationRenderSnapshot | Promise<ClientNavigationRenderSnapshot>): Promise<void>;
  /**
   * Force-drain the queued pre-paint effect for the given renderId without
   * waiting for NavigationCommitSignal to commit. Used by the dev recovery
   * boundary in app-browser-entry.ts: when a render error replaces
   * NavigationCommitSignal with the boundary's null fallback, its
   * useLayoutEffect never fires, so the URL update for the in-flight
   * navigation would otherwise be lost.
   */
  drainPrePaintEffects(renderId: number): void;
  beginNavigationRenderCommit(renderId: number): void;
  commitNavigationRender(renderId: number): void;
  clearCommittedNavigationFailureTargets(renderId: number): void;
  NavigationCommitSignal(this: void, { renderId, children }: {
    renderId: number;
    children?: ReactNode;
  }): ReactNode;
  NavigationHistoryCommit(this: void, { renderId }: {
    renderId: number;
  }): null;
};
export declare function clearHardNavigationLoopGuard(): void;
export declare function navigateDocumentDirectly(href: string, mode: HardNavigationMode): void;
export declare function createBasePathStrippedPathAndSearch(url: URL, basePath: string): string;
export declare function createAppBrowserNavigationController(deps?: BrowserNavigationControllerDeps): BrowserNavigationController;
//#endregion
export { createSnapshotPathAndSearch };