import { VinextMultiStageOutput } from "../server/multi-stage.js";
//#region src/cache/cache-adapters-virtual.d.ts
/**
 * A serializable pointer to a cache adapter module — the shape of each `cache`
 * slot in the vinext() plugin config. Produced by an adapter builder (e.g.
 * `kvDataAdapter(...)` from `@vinext/cloudflare/cache/kv-data-adapter`) or written
 * by hand. `options` must be JSON-serializable: it is inlined into the generated
 * registration module and forwarded to the adapter factory at runtime.
 */
export type CdnCacheAdapterCapabilities = {
  /**
   * Page responses include the current application build identity in the
   * framework-owned `X-Vinext-Build-Id` response header, including responses
   * that are ultimately marked non-cacheable.
   *
   * Deploy adapters use this guarantee to distinguish the newly uploaded
   * Worker from an older version while staged traffic is propagating.
   */
  buildIdentity?: "response-header";
  /**
   * The shared cache selects response variants using every request header
   * named by `Vary`, comparing the header values verbatim.
   *
   * Deploy warmup can address the canonical full-route and loading-shell RSC
   * variants when this guarantee is present.
   */
  responseVary?: "verbatim";
  /** Warm by observing framework `X-Vinext-Cache` admission instead of an edge-cache header. */
  warmup?: "data-cache" | "response-store";
  /**
   * Rewrites and other request routing run before the shared response stage,
   * and the resolved response-stage invocation participates in cache identity.
   *
   * Warm planners may therefore request rewrite source paths: conditional and
   * default route resolutions cannot reuse one another's cached response.
   */
  requestRouting?: "uncached-stage";
  /**
   * Cacheable App Page responses require a build-bound probe manifest before
   * the adapter may emit public shared-cache policy. The adapter's deployment
   * integration is responsible for carrying that manifest into the runtime
   * that serves the corresponding application build.
   */
  routeCacheability?: "probe-manifest";
  /**
   * Whether a provider-specific response header controls the adapter's shared
   * cache. Prerender discovery calls this to avoid collapsing a dynamic route
   * pattern when next.config assigns different cache policy to its concrete
   * pathnames.
   */
  isResponsePolicyHeader?: (name: string) => boolean;
};
export type CacheAdapterBuildOutput = {
  /** Omitted for finalizer-only outputs; staged outputs use `multi-stage`. */
  type?: undefined;
  /** Whether this adapter owns output for the resolved build platform. */
  matchesBuild?: (build: {
    plugins: readonly {
      name?: string;
    }[];
  }) => boolean;
  /** Finalize an emitted directory after other platform output hooks. */
  finalizeBuildOutput?: (output: {
    root: string;
    outDir: string;
    isPrimaryServerOutput: boolean;
  }) => Promise<void> | void;
  /** Package locally prerendered artifacts after the prerender phase completes. */
  finalizePrerenderOutput?: (output: {
    root: string;
    clientOutDir: string;
  }) => Promise<void> | void;
};
export type CacheAdapterDescriptor<O extends Record<string, unknown> = Record<string, unknown>> = {
  /**
   * Module specifier (or absolute path, e.g. from `require.resolve(...)`) whose
   * default export creates the adapter from one `{ env, options }` argument:
   * either a factory `({ env, options }) => adapter` or a class
   * `new Adapter({ env, options })`. Class syntax is invoked with `new`; any
   * other function is called. For a constructor that is not class syntax (an
   * ES5-compiled, bound or Proxy-wrapped class), export
   * `(args) => new Adapter(args)`. The result must be the adapter object
   * itself, not a Promise.
   */
  adapter: string;
  /** JSON-serializable options forwarded to the factory at runtime. */
  options?: O;
  /** Optional adapter-owned platform finalization or generic staged output. */
  output?: CacheAdapterBuildOutput | VinextMultiStageOutput;
  /** Build-time cache semantics used by shared request protocol code. */
  capabilities?: CdnCacheAdapterCapabilities;
};
export declare function hasVerbatimResponseVary(cache?: VinextCacheConfig | null): boolean;
export declare function supportsCanonicalRscWarmup(cache?: VinextCacheConfig | null): boolean;
export declare function cacheWarmupStatusSource(cache?: VinextCacheConfig | null): "cloudflare" | "data-cache" | "vinext";
/** Whether a configured adapter consumes locally prerendered build artifacts. */
export declare function hasCacheAdapterPrerenderOutput(cache?: VinextCacheConfig | null): boolean;
/** Let configured adapters package locally prerendered build artifacts. */
export declare function finalizeCacheAdapterPrerenderOutput(cache: VinextCacheConfig | null | undefined, root: string, output?: {
  clientOutDir?: string;
}): Promise<void>;
export declare function hasUncachedRequestRouting(cache?: VinextCacheConfig | null): boolean;
export declare function hasBuildIdentityResponseHeader(cache?: VinextCacheConfig | null): boolean;
export declare function requiresRouteCacheabilityProbeManifest(cache?: VinextCacheConfig | null): boolean;
/** Whether a response header controls core or the configured CDN adapter. */
export declare function isConfiguredCdnResponsePolicyHeader(cache?: VinextCacheConfig | null, name?: string): boolean;
/**
 * The `cache` option of the vinext() plugin: declaratively register cache
 * handlers instead of calling `setDataCacheHandler()` / `setCdnCacheAdapter()`
 * from a worker entry.
 */
export type VinextCacheConfig = {
  /** Page-level ISR serving strategy (CDN cache adapter). */
  cdn?: CacheAdapterDescriptor;
  /** Data cache (fetch / `"use cache"` / `unstable_cache`) handler. */
  data?: CacheAdapterDescriptor;
};
/** Public virtual module id imported by the server entries. */
export declare const VIRTUAL_CACHE_ADAPTERS = "virtual:vinext-cache-adapters";
/** Request-stage module that cannot retain the data-cache adapter graph. */
export declare const VIRTUAL_CDN_CACHE_ADAPTER = "virtual:vinext-cdn-cache-adapter";
export declare const VINEXT_CACHE_CONFIG_PLUGIN_PROPERTY = "__vinextCacheConfig";
type ViteConfigLoader = {
  loadConfigFromFile: typeof import("vite").loadConfigFromFile;
};
export declare function findVinextCacheConfigInPlugins(plugins: import("vite").PluginOption[] | undefined): Promise<VinextCacheConfig | null>;
export declare function loadVinextCacheConfigFromViteConfig(vite: ViteConfigLoader, root: string): Promise<VinextCacheConfig | null>;
/**
 * Generate the source of the `virtual:vinext-cache-adapters` module for the
 * given config. Always exports `registerConfiguredCacheAdapters(env)`.
 */
export declare function generateCacheAdaptersModule(cache?: VinextCacheConfig): string;
/** Generate request-stage registration without importing a configured data adapter. */
export declare function generateCdnCacheAdapterModule(cache?: VinextCacheConfig): string;
//#endregion