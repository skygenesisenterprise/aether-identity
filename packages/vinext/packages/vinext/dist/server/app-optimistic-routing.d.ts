import { BrowserRouteManifest, BrowserRouteManifestRoute } from "../routing/browser-route-manifest.js";
import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { OptimisticRouteTrieMatch } from "../routing/optimistic-route-trie.js";
//#region src/server/app-optimistic-routing.d.ts
type OptimisticRouteMatch = OptimisticRouteTrieMatch<BrowserRouteManifestRoute>;
export type OptimisticRouteTemplate = {
  elements: AppElements;
  mountedSlotsHeader: string | null;
  omittedBfcacheSegmentIds: readonly string[];
  omittedLayoutIds: readonly string[];
  pageElementIds: readonly string[];
  /** The navigation params of the URL the template was learned from. */
  params: Readonly<Record<string, string | string[]>>;
  routeId: string;
};
type OptimisticNavigationPayload = {
  elements: AppElements;
  params: Record<string, string | string[]>;
  routeParams: Record<string, string | string[]>;
  template: OptimisticRouteTemplate;
  urlParts: readonly string[];
};
export declare function getOptimisticRouteTemplateKey(options: {
  interceptionContext: string | null;
  mountedSlotsHeader: string | null;
  routeId: string;
}): string;
export declare function getOptimisticPrefetchSourceKey(options: {
  cacheKey: string;
  interceptionContext: string | null;
  mountedSlotsHeader: string | null;
}): string;
export declare function matchOptimisticRouteManifestRoute(options: {
  basePath: string;
  href: string;
  routeManifest: BrowserRouteManifest;
}): OptimisticRouteMatch | null;
export declare function resolveOptimisticNavigationParamsForHref(options: {
  basePath: string;
  href: string;
  routeManifest: BrowserRouteManifest;
}): Record<string, string | string[]> | null;
export declare function createOptimisticRouteTemplate(options: {
  allowLoadingShell?: boolean;
  basePath: string;
  elements: AppElements;
  href: string;
  interceptionContext: string | null;
  mountedSlotsHeader: string | null;
  routeManifest: BrowserRouteManifest;
}): OptimisticRouteTemplate | null;
export declare function createOptimisticRouteElements(template: OptimisticRouteTemplate, params?: Readonly<Record<string, string | string[]>>): AppElements;
/**
 * The optimistic shell reveals the prefetch's streamed metadata, such as its
 * title. React won't hide revealed content again in a transition, so while the
 * authoritative payload's own metadata streams, its whole commit, page
 * included, would wait for it. Render that metadata in a new boundary whose
 * fallback is the shell's instead, so the page commits as it streams and the
 * prefetched title stays until the payload's arrives. Next.js likewise renders
 * the prefetched head until the dynamic one resolves (`Head` in app-router.tsx).
 *
 * A payload streams at most one route's metadata. The shell's may carry
 * another concrete route id, since a template learned for one set of params
 * is reused for others. `navigationKey` remounts the boundary on every
 * navigation, so one that already revealed an earlier navigation's metadata
 * can't hold back the next, as Next.js keys `Head` by its vary path.
 */
export declare function keepOptimisticStreamingMetadata(elements: AppElements, optimisticElements: AppElements, navigationKey: string): AppElements;
/**
 * A loading-shell prefetch stops at the first loading boundary, so layouts
 * below that boundary are present in the route metadata but absent from the
 * rendered shell. Do not commit that ancestor fallback when one of those
 * omitted layouts is already mounted with the same semantic identity. Next.js
 * keeps the shared segment active in this case, which also means the ancestor
 * loading boundary does not re-trigger.
 */
export declare function canCommitOptimisticRouteTemplate(options: {
  currentElements: AppElements;
  currentLayoutIds: readonly string[];
  currentParams: Readonly<Record<string, string | string[]>>;
  /** Whether a hidden BFCache entry retains a segment identity. */
  isBfcacheIdentityRetained?: (identity: string) => boolean;
  routeManifest: BrowserRouteManifest;
  /**
   * The elements on screen, when a shell earlier in this navigation replaced
   * the current ones. Defaults to `currentElements`.
   */
  shownElements?: AppElements;
  /** The shell's elements for the target. */
  targetElements?: AppElements;
  targetRouteParams: Readonly<Record<string, string | string[]>>;
  targetUrlParts: readonly string[];
  template: OptimisticRouteTemplate;
}): boolean;
export declare function resolveOptimisticNavigationPayload(options: {
  basePath: string;
  href: string;
  interceptionContext: string | null;
  mountedSlotsHeader: string | null;
  routeManifest: BrowserRouteManifest;
  templates: ReadonlyMap<string, OptimisticRouteTemplate>;
}): OptimisticNavigationPayload | null;
export type LearnedOptimisticRouteTemplate = {
  key: string;
  template: OptimisticRouteTemplate;
};
/**
 * Optimistic route templates and the prefetch sources they were learned from.
 * `clear()` retires every template, so none can outlive the prefetch payload
 * it was derived from, and drops any result a learning started before the
 * clear resolves to. Sources that are still cached are learned again on the
 * next optimistic navigation.
 */
export declare function createOptimisticRouteTemplateStore(): {
  templates: ReadonlyMap<string, OptimisticRouteTemplate>;
  clear(): void;
  hasSource(sourceKey: string): boolean;
  learn(sourceKey: string, learnTemplate: () => Promise<LearnedOptimisticRouteTemplate | null>): Promise<void>;
  pendingLearning(): Promise<void>[];
};
//#endregion