//#region src/shims/cacheability-classification.d.ts
export declare const CACHEABILITY_REQUEST_STATE: unique symbol;
export type RouteCacheabilityOutcome = {
  cacheControl?: string;
  cacheable: boolean;
  classificationFailure?: boolean;
  dynamicUsage?: boolean;
  reason?: string;
  /** App pages: the render proved it left searchParams unread, so its response holds for every query. */
  searchParamsUnread?: true;
  /** A transient classification failure that may succeed on another bounded attempt. */
  retryable?: true;
  /**
   * App page RSC: the status and headers that replace the streamed 200 of a
   * render whose special error rejected its document's shell, once the
   * response is complete.
   */
  status?: number;
  headers?: Readonly<Record<string, string>>;
  /** App pages: the client-router stale time from the completed render's cacheLife. */
  staleTimeSeconds?: number;
  tags?: readonly string[];
};
export type RouteCacheabilityState = {
  admission?: {
    manifest?: unknown;
    policy: "deny" | "manifest" | "runtime";
    representation?: string;
    requestKey?: string;
    routePathname?: string;
  };
  /** Optional admission budget override used by focused runtime tests. */
  captureBudget?: {
    maxBytes: number;
    reservedBytes: number;
  };
  captureDeadlineAt: number;
  complete?: (outcome: RouteCacheabilityOutcome) => void;
  completion?: Promise<RouteCacheabilityOutcome>;
  /** Canonical framework tags most recently handed to the active CDN adapter. */
  cdnCacheTags?: readonly string[];
  /** Private marker surrounding this render's injected client trace metadata. */
  clientTraceMetadataMarker?: string;
  completedResponseBody?: boolean;
  /** Whether admission must translate a completed response through the active adapter. */
  applyCompletedResponsePolicy?: boolean;
  /** Core- or adapter-owned cache policy headers set by next.config, by lowercased name. */
  configCdnCachePolicy?: Map<string, string>;
  explicitConfigCachePolicy?: boolean;
  explicitResponseCachePolicy?: boolean;
  finalResponseVetoReason?: string;
  forcedDynamicReason?: string;
  /** A route-config decision that applies to every concrete identity for this pattern. */
  patternDynamicReason?: string;
  frameworkResponseCachePolicy?: Headers;
  mode: "admit" | "identity" | "probe";
  outcome?: RouteCacheabilityOutcome;
  preserveResponseCachePolicy?: boolean;
  /** Whether an API request carried credentials that must not enter shared caching. */
  credentialedRequest?: boolean;
  /** Cache-key behavior declared by the active CDN adapter. */
  responseVary?: "verbatim";
  /** Concrete pathname resolved by the trusted request stage before rendering. */
  resolvedRoutePathname?: string;
  probeBailout?: {
    kind: "private-cache";
    outcome: RouteCacheabilityOutcome;
  };
  route?: {
    kind: "app-page" | "app-route" | "pages-api" | "pages-page";
    pattern: string;
  };
};
/** Retain canonical tags across completed-response admission and adapter header shaping. */
export declare function recordRouteCacheabilityCdnTags(tags: readonly string[] | undefined): void;
/** Retain the exact trace metadata marker for completed shared-response admission. */
export declare function recordRouteCacheabilityClientTraceMetadataMarker(marker: string): void;
/** Preserve the existing policy when hybrid routing hands the request to Pages Router. */
export declare function preserveRouteCacheabilityResponsePolicy(): void;
export declare function readRouteCacheabilityState(): RouteCacheabilityState | null;
export declare function beginRouteCacheability(kind: "app-page" | "app-route" | "pages-api" | "pages-page", pattern: string): boolean;
/** Forget the route a dispatch began classifying when routing resumes after rejecting it. */
export declare function resetRouteCacheability(): void;
/** Prevent shared caching when request processing before route dispatch was request-specific. */
export declare function markRouteCacheabilityDynamic(reason: string): void;
/** Mark an effective route configuration that makes the whole pattern dynamic. */
export declare function markRouteCacheabilityPatternDynamic(reason: string): void;
/** Read a request-specific routing veto without making the route globally dynamic. */
export declare function getRouteCacheabilityDynamicReason(): string | null;
/** Reuse the active request's bounded response-capture envelope when available. */
export declare function getRouteCacheabilityCaptureOptions(): Pick<RouteCacheabilityState, "captureBudget" | "captureDeadlineAt"> | null;
/** Keep a completed response private without treating it as static-to-dynamic. */
export declare function markRouteCacheabilityFinalResponseUncacheable(reason: string): void;
/** Record that next.config explicitly owns the final response cache policy. */
export declare function markRouteCacheabilityExplicitConfigPolicy(): void;
/** Record a cache policy header, not just Vary, that a next.config rule set. */
export declare function markRouteCacheabilityConfigCdnCachePolicy(name: string, value: string): void;
/** Record a next.config cache policy header with the value a response carries. */
export declare function recordConfigCdnCachePolicyHeader(state: RouteCacheabilityState, name: string, value: string): void;
/** Record an explicit cache policy supplied by the Route Handler itself. */
export declare function markRouteCacheabilityExplicitResponsePolicy(): void;
/** Record that the response body reached clean EOF and is now a replay stream. */
export declare function markRouteCacheabilityResponseBodyComplete(): void;
/** Record framework-owned policy so admission can identify policy added later. */
export declare function captureRouteCacheabilityResponsePolicy(headers: Headers): void;
/** True only for an authenticated probe that must render the matched App Page. */
export declare function isRouteCacheabilityProbe(): boolean;
/** True when the outer Worker must decide cache admission after clean EOF. */
export declare function isRouteCacheabilityEvaluation(): boolean;
/** True for the authenticated routing pass that must not evaluate user components. */
export declare function isRouteCacheabilityIdentityProbe(): boolean;
/** True for every side-effect-free staged Worker observation request. */
export declare function isStagedCacheabilityProbeActive(): boolean;
export declare function deferRouteCacheability(): ((outcome: RouteCacheabilityOutcome) => void) | null;
export declare function recordRouteCacheability(outcome: RouteCacheabilityOutcome): void;
export declare function recordRouteCacheabilityProbeBailout(kind: "private-cache", outcome: RouteCacheabilityOutcome): void;
//#endregion