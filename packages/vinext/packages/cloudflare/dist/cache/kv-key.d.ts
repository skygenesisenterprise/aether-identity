//#region src/cache/kv-key.d.ts
/** Key prefix for cache entries. */
export declare const ENTRY_PREFIX = "cache:";
/**
 * The KV TTL for a configured `ttlSeconds`. A missing, non-finite or
 * nonpositive value falls back to 30 days. Any other value is truncated to
 * whole seconds, as the binding does, and kept within the range KV accepts.
 */
export declare function resolveKvExpirationTtlSeconds(ttlSeconds: number | undefined): number;
export type KvKeySpace = {
  /** Prefix shared by every cache entry, including entries with hashed logical keys. */
  entryPrefix: string;
  entryKey(logicalKey: string): string;
  tagKey(tag: string): string;
};
/** Create the deterministic key namespace for runtime cache operations. */
export declare function createKvKeySpace(appPrefix: string | undefined): KvKeySpace;
//#endregion