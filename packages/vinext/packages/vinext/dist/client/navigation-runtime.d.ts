import { BrowserRouteManifest, BrowserRouteManifestWire } from "../routing/browser-route-manifest.js";
import { AppRouterScrollIntent } from "../shims/app-router-scroll-state.js";
import { CachedRscResponse } from "../shims/app-router-navigation.js";
//#region src/client/navigation-runtime.d.ts
type NavigationRuntimeSnapshot = {
  pathname: string;
  searchParams: [string, string][];
};
export type NavigationRuntimeRscChunk = string | [3, string];
export type NavigationRuntimeRscBootstrap = {
  /** The server's App Router RSC compatibility ID for this page. */
  compatibilityId?: string;
  done?: boolean;
  dynamicStaleTimeSeconds?: number;
  initialCacheKind?: "dynamic" | "static";
  searchParamsFromBrowser?: boolean;
  nav?: NavigationRuntimeSnapshot;
  params?: Record<string, string | string[]>;
  /**
   * The query SSR rendered client pages with, sent after the head when the
   * render turned dynamic too late for `nav` to carry it.
   */
  renderedSearch?: string;
  rsc: NavigationRuntimeRscChunk[];
  /**
   * Client reuse bound in seconds resolved from the initial render's completed
   * `cacheLife` — the done-script sibling of `dynamicStaleTimeSeconds`, which
   * carries the `experimental.staleTimes` config value instead.
   */
  staleTimeSeconds?: number;
};
type NavigationRuntimeKind = "navigate" | "traverse" | "refresh";
type NavigationRuntimeHistoryUpdateMode = "push" | "replace";
export type NavigationRuntimeVisibleCommitMode = "transition" | "synchronous";
type NavigationRuntimePrefetchRouterState = {
  pathAndSearch: string;
  routeId: string;
};
type NavigationRuntimeTraversalIntent = {
  direction: "back" | "forward" | "unknown";
  historyState: unknown;
  targetHistoryIndex: number | null;
};
export type NavigationRuntimeNavigate = (href: string, redirectDepth?: number, navigationKind?: NavigationRuntimeKind, historyUpdateMode?: NavigationRuntimeHistoryUpdateMode, previousNextUrlOverride?: string | null, programmaticTransition?: boolean, traversalIntent?: NavigationRuntimeTraversalIntent, scrollIntent?: AppRouterScrollIntent | null, visibleCommitMode?: NavigationRuntimeVisibleCommitMode, bypassNavigationCache?: boolean) => Promise<void>;
export type NavigationRuntimeFunctions = {
  clearNavigationCaches?: (options?: {
    pingVisibleLinks?: boolean;
  }) => void;
  commitHashNavigation?: (href: string, historyUpdateMode: NavigationRuntimeHistoryUpdateMode, scroll: boolean) => void;
  navigateExternal?: (href: string, historyUpdateMode: NavigationRuntimeHistoryUpdateMode) => Promise<void>;
  navigate?: NavigationRuntimeNavigate;
  getPrefetchRouterState?: () => NavigationRuntimePrefetchRouterState | null;
  /**
   * Called at the start of every App Router navigation so the <Link> shim can
   * reset any link that is still showing a `useLinkStatus()` pending state but
   * is not the one driving this navigation (e.g. a programmatic router.push or
   * a shallow-routing transition). Registered by shims/link.tsx; decoupled
   * through the runtime to avoid a circular import with
   * shims/app-router-navigation.ts.
   */
  notifyLinkNavigationStart?: () => void;
  pingVisibleLinks?: () => void;
  preparePrefetchResponse?: (response: Response) => Promise<unknown>;
  /**
   * The visited (BFCache) response a full prefetch can be fulfilled from, and
   * until when a navigation would still reuse it (null if it wouldn't).
   */
  readVisitedResponseForFullPrefetch?: (rscUrls: readonly string[], interceptionContext: string | null, mountedSlotsHeader: string | null) => {
    navigatedAt: number;
    navigationFreshUntil: number | null;
    response: CachedRscResponse;
  } | null;
  claimCurrentHistoryTreeSnapshot?: (historyUpdateMode: NavigationRuntimeHistoryUpdateMode, previousHistoryState: unknown) => void;
  commitAppOwnedHistoryStateWrite?: (historyUpdateMode: NavigationRuntimeHistoryUpdateMode, previousHistoryState: unknown) => void;
  /**
   * Called after a raw (non-app-owned) history.pushState/replaceState with a
   * URL so an App Router navigation that has not committed yet is discarded,
   * matching Next.js' ACTION_RESTORE.
   */
  discardPendingNavigation?: () => void;
  /**
   * Called before any history.pushState/replaceState so a navigation React is
   * committing writes its URL first, as Next.js does from an insertion effect.
   */
  flushCommittingNavigationUrl?: () => void;
  /**
   * Starts loading the browser RouteManifest chunk, or joins the load in
   * progress. Returns null once the manifest is registered. Created by
   * createNavigationRuntimeRouteManifestLoader.
   */
  loadRouteManifest?: () => Promise<boolean> | null;
};
export type NavigationRuntimeBootstrap = {
  routeManifest: BrowserRouteManifest | null;
  rsc: NavigationRuntimeRscBootstrap | undefined;
};
export type NavigationRuntime = {
  bootstrap: NavigationRuntimeBootstrap;
  functions: NavigationRuntimeFunctions;
};
export declare const NAVIGATION_RUNTIME_KEY: unique symbol;
export declare function isNavigationRuntimeFunctions(value: unknown): value is NavigationRuntimeFunctions;
export declare function getNavigationRuntime(): NavigationRuntime | null;
export declare function registerNavigationRuntimeBootstrap(bootstrap: Partial<NavigationRuntimeBootstrap>): NavigationRuntime;
export declare function registerNavigationRuntimeFunctions(functions: Partial<NavigationRuntimeFunctions>): NavigationRuntime;
export declare function ensureNavigationRuntimeRscBootstrap(): NavigationRuntimeRscBootstrap;
/**
 * The browser entry does not inline the RouteManifest: the manifest grows with
 * every route of the app, so it lives in its own chunk that loads alongside
 * hydration. The navigation planner needs it to classify commits (root layout
 * changes, intercepted payloads, preserved slots), so navigations, commits and
 * prefetches that read it wait for this load first.
 */
export declare function createNavigationRuntimeRouteManifestLoader(importManifest: () => Promise<{
  default: BrowserRouteManifestWire | null;
}>): () => Promise<boolean> | null;
/**
 * Starts or joins the RouteManifest load. Resolves whether it loaded, and
 * returns null once it has (or when no App Router runtime registered a loader).
 */
export declare function loadNavigationRuntimeRouteManifest(): Promise<boolean> | null;
export declare function hasAppNavigationRuntime(): boolean;
/**
 * True when the App Router has installed its runtime bootstrap on `window`,
 * which the inline runtime-metadata script does synchronously in `<head>`.
 *
 * This is a stronger early-life signal than `hasAppNavigationRuntime()` — the
 * latter checks for the fully-wired `navigate` function and so returns false
 * during the brief window between HTML parse and the bootstrap module
 * finishing initialization. Code that needs to differentiate App Router from
 * Pages Router *during hydration* (e.g. the Script shim deciding whether the
 * server-side pre-head splice already emitted the inline beforeInteractive
 * tag) should call this instead.
 */
export declare function hasAppNavigationRuntimeBootstrap(): boolean;
//#endregion