import { VinextMultiStageOutput, VinextResponseStageDispatchOptions, VinextResponseStageTransport } from "./server/multi-stage.js";
import { VinextCacheConfig } from "./cache/cache-adapters-virtual.js";
import { VinextPrerenderConfig } from "./config/prerender.js";
import { NextConfig, NextConfigInput } from "./config/next-config.js";
import { AppStaticExportOptions, StaticExportOptions, StaticExportResult, staticExportApp, staticExportPages } from "./build/static-export.js";
import { VinextImageConfig } from "./image/image-adapters-virtual.js";
import { PluginOption } from "vite";
import { Options } from "@vitejs/plugin-react";
//#region src/index.d.ts
export type VinextOptions = {
  /**
   * Base directory containing the app/ and pages/ directories.
   * Can be an absolute path or a path relative to the Vite root.
   *
   * By default, vinext auto-detects: checks for app/ and pages/ at the
   * project root first, then falls back to src/app/ and src/pages/.
   */
  appDir?: string;
  /**
   * Force-disable App Router detection even when an app/ directory exists.
   * Only the Pages Router pipeline will be active.
   * Intended for testing and tools that need to build only the Pages Router
   * bundle from a hybrid (app + pages) project.
   * @default false
   */
  disableAppRouter?: boolean;
  /**
   * Turn off Next.js-like client chunking in App Router production builds.
   * By default, client components that the same routes use load through one
   * shared chunk, as they do from Next.js' per-route client entries. Set this
   * to load each client component from its own chunk instead, for example to
   * control chunking entirely through your own chunk groups. vinext already
   * turns this chunking off when the client build has chunk groups other than
   * its own (`codeSplitting.groups`, `advancedChunks` or `manualChunks`).
   * @default false
   */
  disableNextLikeChunking?: boolean;
  /**
   * Override the output directory for the RSC server bundle.
   * Absolute paths are used as-is; relative paths are resolved from the
   * Vite root. Defaults to "dist/server".
   * Intended for tests that need to build multiple fixtures in parallel
   * without clobbering each other's output.
   */
  rscOutDir?: string;
  /**
   * Override the output directory for the SSR bundle.
   * Defaults to "dist/server/ssr".
   */
  ssrOutDir?: string;
  /**
   * Override the output directory for the client bundle.
   * Defaults to "dist/client". Like rscOutDir and ssrOutDir, it is not
   * supported by `vinext start` or `output: "standalone"`, which expect the
   * default dist/ layout.
   */
  clientOutDir?: string;
  /**
   * Inline Next.js config for projects that want to configure vinext from
   * vite.config without a separate next.config file.
   *
   * When provided, vinext skips loading next.config.* from disk and uses this
   * value instead. Supports both object-form and function-form config.
   */
  nextConfig?: NextConfigInput;
  /**
   * Auto-register @vitejs/plugin-rsc when an app/ directory is detected.
   * Set to `false` to disable auto-registration (e.g. if you configure
   * @vitejs/plugin-rsc manually with custom options).
   * @default true
   */
  rsc?: boolean;
  /**
   * Options passed to @vitejs/plugin-react (React Fast Refresh + JSX transform).
   * Enabled by default. Set to `false` to disable (e.g. if you configure
   * @vitejs/plugin-react manually in your vite.config.ts), or pass an options
   * object to customize the Babel transform.
   *
   * Pass `{ compiler: true }` to enable the React Compiler. That requires
   * @vitejs/plugin-react 6.1+ and the optional `oxc-transform-react` package.
   * @default true
   */
  react?: Options | boolean;
  /**
   * Enable build-time precompression of static assets (.br, .gz, .zst).
   *
   * When enabled, hashed assets in the client build are precompressed at
   * build time so the production server can serve them without on-the-fly
   * compression overhead.
   *
   * Disabled by default. Not useful when deploying to edge platforms
   * (Cloudflare Workers, Nitro) that handle compression at the CDN layer.
   *
   * Can also be enabled by setting the `VINEXT_PRECOMPRESS=1` environment
   * variable (useful for CI pipelines that cannot modify vite.config.ts).
   * @default false
   */
  precompress?: boolean;
  /**
   * Pre-render routes after `vite build`.
   *
   * Use `true` as shorthand for `{ routes: "*" }`. The object form is
   * available so future releases can support narrower route selections, but
   * currently only `"*"` is supported.
   *
   * The `vinext-cloudflare deploy --prerender-all` flag takes priority when
   * present.
   *
   * @example
   * vinext({ prerender: true })
   *
   * @example
   * vinext({ prerender: { routes: "*" } })
   *
   * @default undefined
   */
  prerender?: VinextPrerenderConfig;
  /**
   * Configure cache handlers declaratively, so you don't need a custom worker
   * entry that calls `setDataCacheHandler()` / `setCdnCacheAdapter()`. Each slot
   * is a `{ adapter, options }` descriptor pointing at an adapter module whose
   * default export is a factory function or a class; either receives one
   * `{ env, options }` argument (classes are invoked with `new`, other
   * functions are called; see `CacheAdapterDescriptor.adapter` for how
   * classes are recognised). The plugin registers them automatically on the
   * first request, passing the host `env` (Worker bindings) so adapters that
   * need a binding — e.g. a KV namespace — can read it.
   *
   * @example
   * import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
   *
   * vinext({
   *   cache: {
   *     data: kvDataAdapter({ binding: "MY_KV" }),
   *   },
   * })
   */
  cache?: VinextCacheConfig;
  /**
   * Configure the server-side image optimizer declaratively. The adapter factory
   * receives the host `env`, allowing bindings such as Cloudflare Images to be
   * used by both built-in and custom worker entrypoints that forward `env`.
   *
   * @example
   * import { imagesOptimizer } from "@vinext/cloudflare/images/images-optimizer";
   *
   * vinext({ images: { optimizer: imagesOptimizer() } })
   */
  images?: VinextImageConfig;
  /**
   * Experimental vinext-only feature flags.
   */
  experimental?: {
    /**
     * Dedup client references emitted from RSC proxy modules in dev.
     * Disabled by default until the behavior is better proven across
     * ecosystem apps.
     * @default false
     */
    clientReferenceDedup?: boolean;
  };
};
export default function vinext(options?: VinextOptions): PluginOption[];
//#endregion
export { type AppStaticExportOptions, type NextConfig, type StaticExportOptions, type StaticExportResult, type VinextMultiStageOutput, type VinextResponseStageDispatchOptions, type VinextResponseStageTransport, staticExportApp, staticExportPages };