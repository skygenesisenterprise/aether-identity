import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { VINEXT_RSC_RENDER_MODE_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { AppRscStateFingerprintInput } from "./app-rsc-state-fingerprint.js";
//#region src/server/app-rsc-cache-busting.d.ts
/**
 * RSC cache-busting hashes cover the headers that make an RSC payload vary.
 * Client-side variant headers must survive transit through CDNs and reverse
 * proxies; stripping them changes the server hash and turns stale URLs into
 * repeated canonicalization redirects.
 */
export declare const VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM = "_rsc";
export declare const VINEXT_RSC_BUILD_ID_HEADER = "X-Vinext-RSC-Build-Id";
export declare const VINEXT_RSC_COMPATIBILITY_ID_HEADER = "X-Vinext-RSC-Compatibility-Id";
export declare const VINEXT_RSC_CONTENT_TYPE = "text/x-component";
type CreateRscRequestHeadersOptions = {
  interceptionContext?: string | null;
  interceptionId?: string | null;
  mountedSlotsHeader?: string | null;
  mountedLayoutsHeader?: string | null;
  includePrefetchHeader?: boolean;
  renderMode?: AppRscRenderMode;
  fetchPriority?: "auto" | "high" | "low";
  nextUrl?: string | null;
  prefetchRouterState?: {
    pathAndSearch: string;
    routeId: string;
  } | null;
  routerState?: AppRscStateFingerprintInput | null;
  deploymentId?: string | null;
};
type ResolveInvalidRscCacheBustingRequestOptions = {
  isRscRequest: boolean;
  request: Request;
};
export declare function getVinextRscCompatibilityId(): string | null;
export declare function applyRscCompatibilityIdHeader(headers: Headers, compatibilityId?: string | null | undefined, buildId?: string | null | undefined): void;
export declare function applyRscDeploymentIdHeader(headers: Headers): void;
export declare function isRscCompatibilityIdCompatible(responseCompatibilityId: string | null | undefined, clientCompatibilityId?: string | null | undefined): boolean;
type RscCompatibilityNavigationDecision = {
  kind: "compatible";
} | {
  hardNavigationTarget: string;
  kind: "hard-navigate";
};
export declare function resolveHardNavigationTargetFromRscResponse(responseUrl: string | null | undefined, currentHref: string, origin: string): string;
export declare function resolveRscCompatibilityNavigationDecision(options: {
  clientCompatibilityId?: string | null;
  currentHref: string;
  origin: string;
  responseCompatibilityId: string | null | undefined;
  responseUrl?: string | null;
}): RscCompatibilityNavigationDecision;
/**
 * Detect the internal RSC cache-busting search param using the same
 * encoding-aware matching as `stripRscCacheBustingSearchParam`
 * (`isRscCacheBustingSearchPair`). The two share a single matcher so a guard
 * built on this helper and the stripper can never disagree on which pairs
 * count as `_rsc`, including encoded-key edge cases like `%5Frsc`.
 */
export declare function hasRscCacheBustingSearchParam(url: URL): boolean;
export declare function computeRscCacheBustingSearchParam(headers: Headers): Promise<string>;
export declare function setRscCacheBustingSearchParam(url: URL, hash: string): void;
export declare function stripRscCacheBustingSearchParam(url: URL): void;
/**
 * Reduce a URL's query to the one `_rsc` value that selects its representation.
 * For RSC requests that is the value `resolveInvalidRscCacheBustingRequest`
 * validated (the first pair), re-serialized; ignored duplicates and encodings
 * are dropped. Other requests keep no `_rsc`, because it selects nothing there.
 */
export declare function keepOnlyValidatedRscCacheBustingSearchParam(url: URL, isRscRequest: boolean): void;
export declare function createCanonicalRscRequestHeaders(deploymentId?: string | null | undefined): Headers;
/** Headers for the deterministic loading-boundary prefetch representation. */
export declare function createCanonicalLoadingShellRscRequestHeaders(deploymentId?: string | null | undefined): Headers;
export declare function createRscRequestHeaders(options?: CreateRscRequestHeadersOptions): Headers;
/**
 * Convert a full, non-contextual navigation request to the definitive ISR RSC
 * variant. Partial/intercepted/mounted-slot payloads remain contextual because
 * their bytes can legitimately differ from the destination's full route.
 */
export declare function canonicalizePrewarmableRscRequestHeaders(headers: Headers): boolean;
/**
 * Convert a search-param shell prefetch to the canonical navigation of its
 * page. The shell renders the page with an empty query (app-page-dispatch.ts),
 * which is what the query-free navigation renders, as Next.js's static
 * prefetch of a page segment never varies on search params. The caller drops
 * the query from the URL.
 */
export declare function canonicalizeDynamicShellRscRequestHeaders(headers: Headers): boolean;
/**
 * Convert an ordinary loading-boundary prefetch to the shared loading-shell
 * variant. The payload is selected by the three retained mode headers; visible
 * router state is transport context and must not fragment the shared response.
 */
export declare function canonicalizeLoadingShellRscRequestHeaders(headers: Headers): boolean;
/**
 * Callers pass a path (usually a parsed URL's pathname + search) or an
 * absolute URL. A pathname can begin with "//", and resolving that as a
 * relative reference would read its first segment as a host, so a path is
 * appended to the base instead of resolved against it.
 */
export declare function parseRscRequestPath(href: string): URL;
/**
 * A pathname as the start of a path-absolute reference. One that begins with
 * "//" would serialize as a protocol-relative URL naming another host, so it
 * keeps a "/." prefix, as the WHATWG URL serializer does. URL resolution drops
 * the dot segment, so the reference still targets the same pathname on the
 * origin it is resolved against.
 */
export declare function toPathAbsolutePathname(pathname: string): string;
/**
 * Serialize the path-absolute reference callers fetch against the app origin.
 * A "//" pathname keeps its "/." prefix so the request still targets the same
 * pathname on the app origin, as Next.js's full-URL fetch does.
 */
export declare function formatRscRequestPath(url: URL): string;
export declare function createRscRequestUrl(href: string, headers: Headers): Promise<string>;
/** Build the definitive full-route RSC URL shared by prefetch and navigation. */
export declare function createCanonicalRscRequestUrl(href: string): string;
export declare function createServerActionRequestUrl(href: string): string;
export declare function createRscRedirectLocation(location: string, request: Request): Promise<string>;
export declare function resolveInvalidRscCacheBustingRequest(options: ResolveInvalidRscCacheBustingRequestOptions): Promise<Response | null>;
//#endregion
export { VINEXT_RSC_RENDER_MODE_HEADER, VINEXT_RSC_VARY_HEADER };