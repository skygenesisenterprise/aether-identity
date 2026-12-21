import { NavigateOptions, PrefetchOptions } from "./internal/app-router-context.js";
import { ReadonlyURLSearchParams } from "./readonly-url-search-params.js";
import { GLOBAL_ACCESSORS_KEY, NavigationContext, NavigationStateAccessors, SegmentMap, ServerInsertedHTMLContext, _registerStateAccessors, clearServerInsertedHTML, flushServerInsertedHTML, getBfcacheIdMapContext, getBfcacheSegmentIdContext, getLayoutSegmentContext, getNavigationContext, renderServerInsertedHTML, setNavigationContext } from "./navigation-context-state.js";
import { BailoutToCSRError, DynamicServerError, HTTP_ERROR_FALLBACK_ERROR_CODE, RedirectType, decodeRedirectError, forbidden, getAccessFallbackHTTPStatus, isBailoutToCSRError, isDynamicServerError, isHTTPAccessFallbackError, isNextRouterError, isRedirectError, notFound, permanentRedirect, redirect, unauthorized, unstable_rethrow } from "./navigation-errors.js";
import { UnrecognizedActionError, unstable_isUnrecognizedActionError } from "./unrecognized-action-error.js";
import * as React$1 from "react";
import { Params } from "@vinext/types/next/upstream/dist/server/request/params";
//#region src/shims/navigation.d.ts
/** basePath from next.config.js, injected by the plugin at build time */
export declare const __basePath: string;
type NavigationListener = () => void;
/** @internal Shared with the App Router navigation runtime. */
export type ClientNavigationState = {
  listeners: Set<NavigationListener>;
  cachedSearch: string;
  cachedReadonlySearchParams: ReadonlyURLSearchParams;
  cachedPathname: string;
  clientParams: Record<string, string | string[]>;
  clientParamsJson: string;
  pendingClientParams: Record<string, string | string[]> | null;
  pendingClientParamsJson: string | null;
  pendingPathname: string | null;
  pendingPathnameNavId: number | null;
  originalPushState: typeof window.history.pushState;
  originalReplaceState: typeof window.history.replaceState;
  patchInstalled: boolean;
  routerHistoryWriteDepth: number;
  routerHistoryWrite: RouterHistoryWrite | null;
  hasPendingNavigationUpdate: boolean;
  suppressUrlNotifyCount: number;
  navigationSnapshotActiveCount: number;
};
/** @internal */
export type RouterHistoryWrite = {
  method: "pushState" | "replaceState";
  data: unknown;
  url: string | URL;
  href: string;
  land: RouterHistoryWriteLanding | undefined;
  threw: boolean;
  landed: boolean;
};
/**
 * Runs as a router history write lands, after any writes a history wrapper
 * installed after boot made before forwarding it. Returns the data to write
 * (re-stamped when those writes moved the traversal indices) and a commit to
 * run once the write succeeds, before any write the wrapper makes after it. A
 * wrapper installed before boot is the original method called after `land`, so
 * writes it makes through the live methods are not accounted for.
 */
export type RouterHistoryWriteLanding = (data: unknown) => {
  data: unknown;
  commit: () => void;
};
type CommitClientNavigationStateOptions = {
  releaseSnapshot?: boolean;
};
export declare function getClientNavigationState(): ClientNavigationState | null;
/**
 * Mark a navigation snapshot as active. Called before startTransition
 * in renderNavigationPayload. While active, hooks prefer the snapshot
 * context value over useSyncExternalStore. Uses a counter (not boolean)
 * to handle overlapping navigations — rapid clicks can interleave
 * activate/deactivate if multiple transitions are in flight.
 */
export declare function activateNavigationSnapshot(): void;
export type ClientNavigationRenderSnapshot = {
  pathname: string;
  search: string;
  searchParams: ReadonlyURLSearchParams;
  params: Record<string, string | string[]>;
  /**
   * The query the server rendered this tree with, when it is known. A rewrite
   * can change it (`/search/:q` -> `/search?q=:q`), so it can differ from
   * `search`. Client page `searchParams` read it (see `client-page-root.tsx`).
   */
  renderedSearch?: string;
};
export declare function getClientNavigationRenderContext(): React$1.Context<ClientNavigationRenderSnapshot | null> | null;
/** @internal */
export declare function useClientNavigationRenderSnapshot(): ClientNavigationRenderSnapshot | null;
/**
 * @param renderedPathAndSearch The path and query the server rendered for this
 * navigation (`X-Vinext-Rendered-Path-And-Search`), when known.
 */
export declare function createClientNavigationRenderSnapshot(href: string, params: Record<string, string | string[]>, renderedPathAndSearch?: string | null): ClientNavigationRenderSnapshot;
export declare function createSnapshotPathAndSearch(snapshot: ClientNavigationRenderSnapshot): string;
export declare function setClientParams(params: Record<string, string | string[]>): void;
export declare function replaceClientParamsWithoutNotify(params: Record<string, string | string[]>): void;
/** Get the current client params (for testing referential stability). */
export declare function getClientParams(): Record<string, string | string[]>;
/**
 * Set the pending pathname for client-side navigation.
 * Strips the base path before storing. Associates the pathname with the given navId
 * so only that navigation (or a newer one) can clear it.
 */
export declare function setPendingPathname(pathname: string, navId: number): void;
/**
 * Clear the pending pathname, but only if the given navId matches the one
 * that set it, or if pendingPathnameNavId is null (no active owner).
 * This prevents superseded navigations from clearing state belonging to newer navigations.
 */
export declare function clearPendingPathname(navId: number): void;
/**
 * Returns the current pathname.
 * Server: from request context. Client: from window.location.
 */
export declare function usePathname(): string;
/**
 * Returns the current search params as a read-only URLSearchParams.
 */
export declare function useSearchParams(): ReadonlyURLSearchParams;
/**
 * Returns the dynamic params for the current route.
 */
export declare function useParams<T extends Params = Params>(): T | null;
/**
 * Commit pending client navigation state to committed snapshots.
 *
 * navId is optional: callers that don't own pendingPathname (for example,
 * superseded pre-paint cleanup) may pass undefined to flush URL/params state
 * without clearing pendingPathname owned by the active navigation. Such callers
 * must opt in explicitly if they also own an activated render snapshot.
 */
export declare function commitClientNavigationState(navId?: number, options?: CommitClientNavigationStateOptions): void;
/**
 * App Router's useRouter — returns push/replace/back/forward/refresh.
 * Different from Pages Router's useRouter (next/router).
 *
 * Preserves the mounted AppRouterContext router as the authority for methods
 * and layers the nearest segment's contextual `bfcacheId` on top.
 */
export declare function useRouter(): {
  back(): void;
  forward(): void;
  refresh(): void;
  push(href: string, options?: NavigateOptions): void;
  replace(href: string, options?: NavigateOptions): void;
  prefetch(href: string, options?: PrefetchOptions): void;
  experimental_gesturePush?(href: string, options?: NavigateOptions): void;
  bfcacheId: string;
};
/**
 * Returns the active child segment one level below the layout where it's called.
 *
 * Returns the first segment from the route tree below this layout, including
 * route groups (e.g., "(marketing)") and resolved dynamic params. Returns null
 * if at the leaf (no child segments).
 *
 * @param parallelRoutesKey - Which parallel route to read (default: "children")
 */
export declare function useSelectedLayoutSegment(parallelRoutesKey?: string): string | null;
/**
 * Returns all active segments below the layout where it's called.
 *
 * Each layout in the App Router tree wraps its children with a
 * LayoutSegmentProvider whose value is a map of parallel route key to
 * segment arrays. The "children" key is the default parallel route.
 *
 * @param parallelRoutesKey - Which parallel route to read (default: "children")
 */
export declare function useSelectedLayoutSegments(parallelRoutesKey?: string): string[];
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
export declare function useServerInsertedHTML(callback: () => unknown): void;
//#endregion
export { BailoutToCSRError, DynamicServerError, GLOBAL_ACCESSORS_KEY, HTTP_ERROR_FALLBACK_ERROR_CODE, type NavigationContext, type NavigationStateAccessors, ReadonlyURLSearchParams, RedirectType, type SegmentMap, ServerInsertedHTMLContext, UnrecognizedActionError, _registerStateAccessors, clearServerInsertedHTML, decodeRedirectError, flushServerInsertedHTML, forbidden, getAccessFallbackHTTPStatus, getBfcacheIdMapContext, getBfcacheSegmentIdContext, getLayoutSegmentContext, getNavigationContext, isBailoutToCSRError, isDynamicServerError, isHTTPAccessFallbackError, isNextRouterError, isRedirectError, notFound, permanentRedirect, redirect, renderServerInsertedHTML, setNavigationContext, unauthorized, unstable_isUnrecognizedActionError, unstable_rethrow };