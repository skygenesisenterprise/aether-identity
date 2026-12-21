import { CachedAppPageValue, CachedRouteValue } from "../shims/cache-handler.js";
import { IsrWritePolicy } from "./isr-cache.js";
//#region src/server/seed-cache.d.ts
type PrerenderCacheSeedMetadata = {
  expireSeconds?: number;
  revalidateSeconds?: number;
  /** Client reuse bound resolved by the prerender, replayed on cache hits. */
  staleSeconds?: number;
  /**
   * Path-derived implicit tags (`/foo`, `_N_T_/foo`, `_N_T_/foo/page`, ...)
   * required for `revalidatePath()` to invalidate the seeded entry. See #1486.
   */
  tags?: string[];
};
type PrerenderCacheSeedOptions = {
  buildAppPageHtmlKey?: (pathname: string) => string;
  buildAppPageFallbackShellKey?: (pathname: string, suffix: "html" | "rsc") => string;
  buildAppPageRscKey?: (pathname: string) => string;
  buildAppRouteKey?: (pathname: string) => string;
  writeAppPageEntry?: (key: string, data: CachedAppPageValue, metadata: PrerenderCacheSeedMetadata) => Promise<void>;
  writeAppRouteEntry?: (key: string, data: CachedRouteValue, policy: IsrWritePolicy) => Promise<void>;
};
/**
 * Read pre-rendered routes from disk and seed the active CacheHandler.
 *
 * Call this during production server startup, before any requests are served.
 * If the manifest doesn't exist (no prerender phase was run), this is a no-op.
 *
 * @param serverDir - Path to `dist/server/` (where vinext-prerender.json lives)
 * @returns The number of routes seeded (0 if no manifest or no renderable routes).
 */
export declare function seedMemoryCacheFromPrerender(serverDir: string, options?: PrerenderCacheSeedOptions): Promise<number>;
//#endregion