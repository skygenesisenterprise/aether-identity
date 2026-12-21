//#region src/utils/cache-life-profiles.d.ts
export type CacheLifeConfig = {
  stale?: number;
  revalidate?: number;
  expire?: number;
};
/** Next.js's built-in profiles (`defaultConfig.cacheLife` in config-shared.ts). */
export declare const BUILT_IN_CACHE_LIFE_PROFILES: Readonly<Record<string, Readonly<CacheLifeConfig>>>;
/**
 * Merge next.config `cacheLife` profiles over the built-ins, as Next.js does
 * in `assignDefaultsAndValidate` (server/config.ts): a user profile replaces
 * the built-in of the same name whole, and only `default` gets its missing
 * fields filled: `stale` from `staleTimes.static`, `revalidate` from the
 * built-in, `expire` from `expireTime`. That includes the built-in `default`,
 * whose `stale` is unset in Next.js's defaults too. The other profiles keep
 * their gaps, which the "use cache" store resolves from `default`.
 *
 * Next.js only schema-checks these profiles (fields must be numbers) and
 * warns; `revalidate > expire` is checked for `cacheLife({...})` calls, not
 * for config profiles.
 */
export declare function resolveCacheLifeProfiles(userProfiles: unknown, defaults: {
  expireTime: number;
  staticStaleTime: number;
}, warn: (message: string) => void): Record<string, CacheLifeConfig>;
/** Serialize resolved profiles for the `__VINEXT_CACHE_LIFE_PROFILES` define. */
export declare function serializeCacheLifeProfiles(profiles: Record<string, CacheLifeConfig>): string;
/**
 * Read the `__VINEXT_CACHE_LIFE_PROFILES` define. When absent, the profiles a
 * next.config without `cacheLife` resolves to.
 */
export declare function parseCacheLifeProfiles(serialized: string | undefined): Record<string, CacheLifeConfig>;
//#endregion