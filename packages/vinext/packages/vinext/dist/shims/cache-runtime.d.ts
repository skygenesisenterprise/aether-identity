import { CacheLifeConfig } from "../utils/cache-life-profiles.js";
import { CacheFlightArguments } from "./cache-flight-arguments.js";
//#region src/shims/cache-runtime.d.ts
export declare function replayCachedFunction(fn: object, args: CacheFlightArguments): Promise<unknown>;
/**
 * Used purely as `cause` for the nested-dynamic cache error: its captured stack
 * points at the inner "use cache" invocation that propagated a dynamic cache
 * life up to the outer cache. Constructed eagerly while the caller is still on
 * the synchronous stack.
 */
export declare class NestedDynamicUseCacheError extends Error {
  constructor();
}
export type CacheContext = {
  /** Tags collected via cacheTag() during execution */
  tags: string[];
  /** Cache life configs collected via cacheLife() — minimum-wins rule applies */
  lifeConfigs: CacheLifeConfig[];
  /** Resolved lives of nested caches; they only constrain fields cacheLife() left unset */
  nestedLifeConfigs: CacheLifeConfig[];
  /** Cache variant: "default" | "remote" | "private" */
  variant: string;
  /** Root params observed while producing this public cache entry. */
  readRootParamNames?: Set<string>;
  /** Whether cacheLife() was called with an explicit revalidate value */
  hasExplicitRevalidate: boolean;
  /** Whether cacheLife() was called with an explicit expire value */
  hasExplicitExpire: boolean;
  /**
   * The first nested public "use cache" invocation with a dynamic cache life
   * (revalidate === 0 or expire < DYNAMIC_EXPIRE) that propagated up to this
   * cache. Used as `cause` for the nested-dynamic cache error.
   */
  dynamicNestedCacheError: Error | undefined;
  /**
   * Dynamic request API error recorded inside this cache scope. This persists
   * even if user code catches the original throw, so the wrapper can avoid
   * storing request-specific output under a shared cache key.
   */
  invalidDynamicUsageError?: unknown;
};
export declare const cacheContextStorage: import("async_hooks").AsyncLocalStorage<CacheContext>;
/**
 * Get the current cache context. Returns null if not inside a "use cache" function.
 */
export declare function getCacheContext(): CacheContext | null;
/**
 * Build the shared-cache key for a "use cache" function from its build-scoped
 * identity and serialized arguments.
 *
 * This is a logical handler key, not a storage key. Backend-specific adapters
 * are responsible for mapping it to their physical key constraints after
 * applying any storage prefixes.
 *
 * Exported for testing.
 */
export declare function buildUseCacheKey(id: string, keySeed: string | undefined, argsKey?: string): string;
export type PrivateCacheState = {
  _privateCache: Map<string, unknown> | null;
};
/**
 * Run a function within a private cache ALS scope.
 * Ensures per-request isolation for "use cache: private" entries
 * on concurrent runtimes.
 */
export declare function runWithPrivateCache<T>(fn: () => Promise<T>): Promise<T>;
export declare function runWithPrivateCache<T>(fn: () => T | Promise<T>): T | Promise<T>;
/**
 * Clear the private per-request cache. Should be called at the start of each request.
 * Only needed when not using runWithPrivateCache() (legacy path).
 */
export declare function clearPrivateCache(): void;
export type RegisterCachedFunctionOptions = {
  /**
   * Whether the original function declaration accepts a second argument.
   * Function.length cannot represent default or rest parameters, so the
   * transform records this separately for metadata parent resolution.
   */
  acceptsSecondArgument?: boolean;
  /** Number of declared arguments supplied by the directive transform. */
  argumentCount?: number;
  /**
   * Set only for an inline function that closes over values. It decrypts the
   * capture envelope bound ahead of the call arguments and must reject any
   * other first argument.
   */
  decryptCaptures?: (value: unknown) => Promise<unknown[]>;
  encodeInvocation?: (args: CacheFlightArguments) => Promise<string>;
  serverReferenceId?: string;
};
/**
 * Register a function as a cached function. This is called by the Vite
 * transform for each "use cache" function.
 *
 * @param fn - The original async function
 * @param id - A stable identifier for the function (module path + export name)
 * @param variant - Cache variant: "" (default/shared), "remote", "private"
 * @returns A wrapper function that checks cache before calling the original
 */
export declare function registerCachedFunction<TArgs extends unknown[], TResult>(fn: (...args: TArgs) => Promise<TResult>, id: string, variant?: string, options?: RegisterCachedFunctionOptions): (...args: TArgs) => Promise<TResult>;
/** Memoize in one React render without skipping cache guards or scoped serialization. */
export declare function memoizeInCacheScope<TArgs extends unknown[], TResult>(fn: (...args: TArgs) => TResult): (...args: TArgs) => TResult;
/** Whether a loaded server reference is a transformed `"use cache"` function. */
export declare function isUseCacheFunction(value: unknown): value is (...args: unknown[]) => Promise<unknown>;
//#endregion