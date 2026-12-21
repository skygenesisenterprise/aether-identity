import { parseWranglerConfig } from "./wrangler-config.js";
//#region src/tpr.d.ts
export type TPROptions = {
  /** Project root directory. */
  root: string;
  /** Wrangler config path, relative to root unless absolute. */
  config?: string;
  /** Wrangler environment whose custom domain should be analyzed. */
  env?: string;
  /** Explicit domain used to resolve the analytics zone, overriding Wrangler routes. */
  hostname?: string;
  /** Read domains from generated Build Output instead of a Wrangler config. */
  typedConfig?: boolean;
  /** Analytics lookback window in hours. Default: 24. */
  window: number;
  /** Built static assets directory; requests for its files are not rendered pages. */
  assetsDir?: string;
  /** Next.js basePath; public files are served below it but built at the assets root. */
  basePath?: string;
};
export type TPRRouteResult = {
  routes: TrafficEntry[];
  /** Custom-domain origin from typed Build Output for staged pre-warming. */
  targetUrl?: string;
  /** If TPR was skipped, the reason. */
  skipped?: string;
};
export type TrafficEntry = {
  path: string;
  requests: number;
};
export type SelectedRoutes = {
  routes: TrafficEntry[];
  totalRequests: number;
  coveredRequests: number;
  coveragePercent: number;
};
/**
 * Generate zone lookup candidates from shortest (2-part) to longest.
 * Tries the most common case first (e.g., "example.com") and progressively
 * adds labels for multi-part TLDs (e.g., "co.uk" → "example.co.uk").
 *
 * "shop.example.com"    → ["example.com", "shop.example.com"]
 * "shop.example.co.uk"  → ["co.uk", "example.co.uk", "shop.example.co.uk"]
 * "example.com"         → ["example.com"]
 */
export declare function domainCandidates(domain: string): string[];
/** Filter out non-page requests (static assets, API routes, internal routes). */
export declare function filterTrafficPaths(entries: TrafficEntry[], options?: {
  assetsDir?: string;
  basePath?: string;
}): TrafficEntry[];
/**
 * Walk the ranked traffic list, accumulating request counts until the
 * coverage target is met or the hard cap is reached.
 */
export declare function selectRoutes(traffic: TrafficEntry[], coverageTarget: number, limit: number): SelectedRoutes;
/**
 * Resolve ranked traffic paths. The standard CDN pre-warming flow owns route
 * matching, coverage selection, rendering, and cache admission.
 */
export declare function resolveTPRRoutes(options: TPROptions): Promise<TPRRouteResult>;
//#endregion
export { parseWranglerConfig };