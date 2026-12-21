import { CacheLifeConfig } from "../../utils/cache-life-profiles.js";
//#region src/shims/internal/cache-context-accessor.d.ts
type CacheContextLike = {
  tags: string[];
  lifeConfigs: CacheLifeConfig[];
  variant: string;
  readRootParamNames?: Set<string>;
  hasExplicitRevalidate: boolean;
  hasExplicitExpire: boolean;
  dynamicNestedCacheError: Error | undefined;
};
export declare function _registerCacheContextAccessor(fn: () => CacheContextLike | null): void;
export declare function getRegisteredCacheContext(): CacheContextLike | null;
/** Record a root-param dependency on the active public `"use cache"` scope. */
export declare function _recordUseCacheRootParamRead(name: string): void;
//#endregion