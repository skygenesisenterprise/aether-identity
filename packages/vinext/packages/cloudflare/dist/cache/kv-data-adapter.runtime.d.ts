import { KvDataAdapterOptions } from "./kv-data-adapter.js";
import { ENTRY_PREFIX } from "./kv-key.js";
import { ExecutionContextLike } from "vinext/shims/request-context";
import { CacheHandler, CacheHandlerValue, IncrementalCacheValue } from "vinext/shims/cache";
//#region src/cache/kv-data-adapter.runtime.d.ts
type KVNamespace = {
  get(key: string, options?: {
    type?: string;
    cacheTtl?: number;
  }): Promise<string | null>;
  get(key: string, options: {
    type: "arrayBuffer";
  }): Promise<ArrayBuffer | null>;
  /** Bulk read, capped at 100 keys per call. */
  get(keys: string[], options?: {
    type?: string;
    cacheTtl?: number;
  }): Promise<Map<string, string | null>>;
  put(key: string, value: string | ArrayBuffer | ReadableStream, options?: {
    expirationTtl?: number;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: Array<{
      name: string;
      metadata?: Record<string, unknown>;
    }>;
    list_complete: boolean;
    cursor?: string;
  }>;
};
/**
 * Cloudflare KV data cache handler.
 *
 * @deprecated Consumers should not instantiate or register this handler by
 * hand. Configure it declaratively via the `cache.data` option on the
 * `vinext()` plugin, using the {@link kvDataAdapter} builder:
 *
 * ```ts
 * import { vinext } from "vinext";
 * import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
 *
 * export default defineConfig({
 *   plugins: [vinext({ cache: { data: kvDataAdapter({ binding: "VINEXT_KV_CACHE" }) } })],
 * });
 * ```
 *
 * `kvDataAdapter()` is safe to call from `vite.config.ts` — it never touches
 * the Workers runtime — and the plugin defers instantiation of this handler to
 * the first request. This class stays exported for the runtime factory and for
 * backwards compatibility, but is not the recommended consumer API.
 */
export declare class KVCacheHandler implements CacheHandler {
  private kv;
  private keySpace;
  private ctx;
  private ttlSeconds;
  /** Local in-memory cache for tag invalidation markers. Avoids redundant KV reads. */
  private _tagCache;
  /** Monotonic ordering for concurrent tag-cache fills and local invalidations. */
  private _tagCacheOrder;
  /** TTL (ms) for local tag cache entries. After this, re-fetch from KV. */
  private _tagCacheTtl;
  /** Read options for entry keys only. `undefined` keeps the KV default cacheTtl. */
  private _entryReadOptions;
  constructor(kvNamespace: KVNamespace, options?: {
    appPrefix?: string;
    ctx?: ExecutionContextLike;
    ttlSeconds?: number;
    /** TTL in milliseconds for the local tag cache. Defaults to 5000ms. */
    tagCacheTtlMs?: number;
    /** KV `cacheTtl` in seconds for entry reads. Off by default, never used for tag markers. */
    entryCacheTtlSeconds?: number;
  });
  private _entryKey;
  private _tagKey;
  get(key: string, _ctx?: Record<string, unknown>): Promise<CacheHandlerValue | null>;
  /**
   * Load the invalidation markers these tags still need into the local cache.
   * Tags a recent read already cached cost nothing, so the entry-tag batch only
   * pays for what the soft-tag batch did not already fetch.
   */
  private _primeTagCache;
  /**
   * Read every marker key, one round trip per 100-key chunk.
   *
   * Markers never take the entry `cacheTtl`: `revalidateTag()` writes them, so
   * a longer colo cache would hide a publish from that colo for its span. They
   * keep KV's own default cacheTtl of 60 s.
   */
  private _readTagMarkers;
  /**
   * Report whether any tag expired an entry last modified at `lastModified`:
   * its marker's expire time is at or after `lastModified` and, for a cacheLife
   * profile's marker, has passed.
   * Call `_primeTagCache` for the same tags first — a tag with no cache entry
   * counts as never invalidated. Pass `requireFresh` to call it before a prime,
   * so an entry past `tagCacheTtlMs` does not answer for a tag it never re-read.
   */
  private _hasRevalidatedTag;
  /** Report whether any primed tag was marked stale after `lastModified`. */
  private _hasStaleTag;
  set(key: string, data: IncrementalCacheValue | null, ctx?: Record<string, unknown>): Promise<void>;
  revalidateTag(tags: string | string[], durations?: {
    expire?: number;
  }): Promise<void>;
  /**
   * Invalidate all cache entries whose path tags fall under `pathPrefix`.
   *
   * Uses KV list metadata to discover tags without fetching entry values —
   * entries written by `set()` store their tags in KV metadata, so
   * `kv.list()` returns them inline with each key. This makes prefix
   * invalidation O(list_pages) instead of O(entries × get).
   *
   * Entries written before metadata was added (no metadata.tags) are
   * gracefully skipped — they'll be picked up on next `set()` which
   * writes metadata.
   *
   * When present, this method fully replaces the `revalidateTag` call
   * path in `revalidatePath()` — implementors own all path-based tag
   * handling.
   */
  revalidateByPathPrefix(pathPrefix: string): Promise<void>;
  /**
   * Clear the in-memory tag cache for this KVCacheHandler instance.
   *
   * Note: KVCacheHandler instances are typically reused across multiple
   * requests in a Cloudflare Worker. The `_tagCache` is intentionally
   * cross-request — it reduces redundant KV reads for recently-seen tags
   * across all requests hitting the same isolate, bounded by `tagCacheTtlMs`
   * (default 5s). vinext does NOT call this method per request.
   *
   * This is an opt-in escape hatch for callers that need stricter isolation
   * (e.g., tests, or environments with custom lifecycle management).
   * Callers that require per-request isolation should either construct a
   * fresh KVCacheHandler per request or invoke this method explicitly.
   */
  resetRequestCache(): void;
  /**
   * Clean up a bad entry only when this read cannot be an explicitly cached
   * older version of the shared KV value. KV has no conditional delete, so a
   * cached read must remain a non-destructive miss.
   */
  private _deleteEntryReadInBackground;
  /**
   * Fire a KV delete in the background.
   * Prefers the per-request ExecutionContext from ALS (set by
   * runWithExecutionContext in the worker entry) so that background KV
   * operations are registered with the correct request's waitUntil().
   * Falls back to the constructor-provided ctx for callers that set it
   * explicitly, and to fire-and-forget when neither is available (Node.js dev).
   */
  private _deleteInBackground;
  /**
   * Execute a KV put and return the promise so callers can await completion.
   * Also registers with ctx.waitUntil() so the Workers runtime keeps the
   * isolate alive even if the caller does not await the returned promise.
   */
  private _put;
}
declare const createKvDataCacheAdapter: ({ env, options }: {
  env?: Record<string, unknown>;
  options?: KvDataAdapterOptions;
}) => CacheHandler;
//#endregion
export { ENTRY_PREFIX, createKvDataCacheAdapter as default };