import { CdnCacheAdapterCapabilities } from "../cache/cache-adapters-virtual.js";
import { VinextRouteRootConfig } from "../config/prerender.js";
import { ResolvedNextConfig } from "../config/next-config.js";
import { MatcherConfig } from "../server/middleware-matcher.js";
//#region src/build/prerender-paths.d.ts
export type PrerenderRoutePattern = {
  kind: "app-page" | "app-route" | "pages-page";
  pattern: string;
  /** Closed-world safety facts for probe coordinator optimizations. */
  cacheabilityProbe?: {
    canPrunePattern: boolean;
    /** HTML pathname shared by alternate representations of this route. */
    concretePathname?: string;
    /** The uncached request stage may resolve this public path to another route. */
    routeMayResolve?: boolean;
    /** A request representation may terminate before reaching the response stage. */
    requestStageMayTerminate?: boolean;
    /**
     * Not listed by the route's own static generation (`generateStaticParams`,
     * `getStaticPaths` or a route without dynamic segments): picked from
     * traffic, or, for an App page route, not listed by this route itself,
     * which includes a route that isn't static or SSG and a path another
     * route generates. A path both listed and picked counts as listed.
     */
    unlisted?: boolean;
  };
};
export type PrerenderPathManifest = {
  /** App Page HTML paths after hybrid route ownership has been resolved. */
  appPaths?: string[];
  basePath?: string;
  buildId?: string;
  /** Opaque per-build identity emitted by CDN adapter page responses. */
  buildIdentity?: string;
  deploymentId?: string;
  /** Opaque per-build identity emitted by RSC responses. */
  rscBuildId?: string;
  responseVary?: CdnCacheAdapterCapabilities["responseVary"];
  /** App Router paths discovered without rendering their page responses. */
  rscPaths?: string[];
  /** Statically eligible App Route Handler request paths. */
  routeHandlerPaths?: string[];
  /** App Router paths with an ordinary main-tree loading boundary. */
  loadingShellPaths?: string[];
  /** Every App page route pattern with an ordinary main-tree loading boundary. */
  loadingBoundaryRoutePatterns?: string[];
  /** Pages Router paths selected by the existing HTML warm discovery pass. */
  pagesPaths?: string[];
  /** Pages Router JSON data identities corresponding to discovered static paths. */
  pagesDataPaths?: string[];
  /** Public paths omitted because configured routes can replace their page response. */
  excludedWarmPaths?: string[];
  /** Static dynamic-route patterns with no build-discovered concrete path. */
  fallbackRoutePatterns?: PrerenderRoutePattern[];
  /** Resolved route ownership for grouping cacheability probes without re-matching paths. */
  routePatterns?: Record<string, PrerenderRoutePattern>;
  trailingSlash?: boolean;
  paths: string[];
};
export declare const PRERENDER_PATH_DISCOVERY_ENV = "__VINEXT_PRERENDER_PATH_DISCOVERY";
export declare const PRERENDER_PATHS_MANIFEST = "vinext-prerender-paths.json";
export declare const DEFAULT_REMOTE_PATH_DISCOVERY_RETRY_DELAY_MS = 1000;
export declare const DEFAULT_REMOTE_PATH_DISCOVERY_PHASE_TIMEOUT_MS = 120000;
type PrerenderPathDiscoveryOptions = {
  root: string;
  /** Additional concrete public paths to resolve through the route graph. */
  candidatePaths?: readonly string[];
  /** Resolve only candidate paths instead of enumerating dynamic route hooks. */
  candidatePathsOnly?: boolean;
  /** Fully resolved Next.js config. Loaded from disk when omitted. */
  nextConfig?: ResolvedNextConfig;
  appDir?: string | null;
  pagesDir?: string | null;
  routeRootConfig?: VinextRouteRootConfig | null;
  pagesBundlePath?: string;
  rscBundlePath?: string;
  buildIdentity?: CdnCacheAdapterCapabilities["buildIdentity"];
  responseVary?: CdnCacheAdapterCapabilities["responseVary"];
  requestRouting?: CdnCacheAdapterCapabilities["requestRouting"];
  isResponsePolicyHeader?: CdnCacheAdapterCapabilities["isResponsePolicyHeader"];
  /** Include canonical RSC identities without claiming support for arbitrary Vary fields. */
  includeCanonicalRsc?: boolean;
  /** Execute dynamic path hooks against an already-uploaded Worker. */
  pathDiscoveryTarget?: {
    baseUrl: string;
    headers?: HeadersInit;
    /** Retry transient staged-version routing responses before failing discovery. */
    phaseTimeoutMs?: number;
    retries?: number;
    retryDelayMs?: number;
  };
};
/** @internal Match the pathname forms and locale provenance used by middleware runtime. */
export declare function matchesMiddlewareWarmPath(pathname: string, matcher: MatcherConfig | undefined, i18n: ResolvedNextConfig["i18n"], options?: {
  basePath?: string;
  /**
   * Whether the path's Pages data request reaches middleware slashed
   * (`shouldAddTrailingSlashToPagesDataPath`). Omit for a path without a
   * Pages data target.
   */
  pagesDataTrailingSlash?: boolean;
  skipProxyUrlNormalize?: boolean;
  trailingSlash?: boolean;
}): boolean;
export declare function discoverPrerenderPathManifest(options: PrerenderPathDiscoveryOptions): Promise<PrerenderPathManifest | null>;
export declare function emitPrerenderPathManifest(options: PrerenderPathDiscoveryOptions): Promise<PrerenderPathManifest | null>;
//#endregion