import { UserConfig } from "vite";
//#region src/build/client-build-config.d.ts
type ClientAssetFileNameInfo = {
  readonly name?: string;
  readonly names?: readonly string[];
  readonly originalFileName?: string;
  readonly originalFileNames?: readonly string[];
};
/**
 * Routes client assets into Next-compatible subtrees: `.css` sources go to
 * `<assetsDir>/css/`, everything else to `<assetsDir>/media/`. Returned as a
 * function so it can inspect every source-name candidate Rolldown records for
 * an asset (a single output asset can carry several `originalFileNames`).
 */
export declare function createClientAssetFileNames(assetsDir: string): (assetInfo: ClientAssetFileNameInfo) => string;
/**
 * The App Router client build module that registers the client references
 * whose modules are in the "vinext" chunk (see
 * plugins/rsc-client-reference-loaders.ts). It joins that chunk, so it loads
 * with the browser entry without adding to the entry's own chunk.
 */
export declare const RESOLVED_EAGER_CLIENT_REFERENCES_ID = "\0virtual:vinext-client-reference-eager";
/**
 * Create a manualChunks function for client builds.
 *
 * Splits the client bundle into:
 * - "framework" — React, ReactDOM, and scheduler (loaded on every page)
 * - "vinext"    — shared vinext runtime shims
 * - "vinext-navigation" — the next/navigation hooks, in Pages Router builds
 * - "vinext-app-router" — the App Router navigation runtime, in builds with
 *   Pages Router pages
 *
 * Route-owned (App Router) or page-owned (Pages Router) client shims and all
 * other vendor code are left to the bundler's graph-based chunking so they
 * load only where they're used.
 *
 * Why not split every npm package into its own chunk?
 * - Per-package splitting (`vendor-X`) creates 50-200+ chunks for a
 *   typical app, far exceeding the ~25-request sweet spot for HTTP/2.
 * - gzip/brotli compress small files poorly — each file restarts with
 *   an empty dictionary, losing ~5-15% total compressed size vs fewer
 *   larger chunks (Khan Academy measured +2.5% wire size with 10x
 *   more files containing less raw code).
 * - ES module evaluation has per-module overhead that compounds on
 *   mobile devices.
 * - No major Vite-based framework (Remix, SvelteKit, Astro, TanStack)
 *   uses per-package splitting. Next.js only isolates packages >160KB.
 * - The bundler's graph-based splitting already handles the common case
 *   well: shared dependencies between routes get their own chunks,
 *   and route-specific code stays in route chunks.
 */
export declare function createClientManualChunks(shimsDir: string, preserveRouteBoundaries?: boolean, splitAppRouterRuntime?: boolean): (id: string) => string | undefined;
/**
 * Web Worker output names. Workers are hash-only like client chunks, so their
 * URLs don't publish source file names. Vite bundles each worker separately
 * and stores the outputs by file name, so two workers' entries or chunks with
 * identical code would share `[hash].js` and one's source map would overwrite
 * the other's. Each name therefore also carries an opaque id derived from the
 * chunk's module ids (root-relative for files).
 */
export declare function createWorkerFileNames(assetsDir: string, root: string): {
  entryFileNames: (chunk: {
    facadeModuleId: string | null;
    moduleIds?: readonly string[];
  }) => string;
  chunkFileNames: (chunk: {
    facadeModuleId: string | null;
    moduleIds?: readonly string[];
  }) => string;
};
/**
 * vinext's client output file names, limited to the ones the incoming client
 * environment config leaves unset. Vite merges `config` hook results over the
 * user's config, so vinext applies these from `configEnvironment` instead: by
 * then the user's top-level `build` and `environments.client.build` are merged
 * into the client environment, and a user-provided pattern wins.
 *
 * Returns null for array-shaped output, which cannot be augmented without Vite
 * concatenating a second output entry. Array-shaped client output is advanced
 * config vinext doesn't support: Vite also appends vinext's own client output
 * object (code splitting) to the user's array, producing an extra bundle.
 */
export declare function createClientOutputFileNameDefaults(output: VinextBuildBundlerOptions["output"], assetsDir: string): {
  entryFileNames?: string | undefined;
  chunkFileNames?: string | undefined;
  assetFileNames?: ((assetInfo: ClientAssetFileNameInfo) => string) | undefined;
} | null;
/** Entry, chunk and asset file names from a (non-array) bundler output config. */
export declare function getOutputFileNames(output: VinextBuildBundlerOptions["output"]): Pick<VinextBuildOutput, "entryFileNames" | "chunkFileNames" | "assetFileNames">;
/**
 * User-provided client file name patterns vinext cannot serve correctly:
 * - outside `assetsDir`: built-asset URLs, immutable caching and
 *   precompression all assume client output lives there;
 * - without `[hash]`: everything under `assetsDir` is served
 *   `immutable`, so an unhashed URL would pin stale code for a year;
 * - JS not ending in `.js`: client metadata and Pages Router script
 *   tags only recognize `.js` chunks;
 * - assets not ending in `[extname]` (or `.[ext]`): CSS without its real
 *   extension is served as `application/octet-stream` and rejected by browsers.
 * - asset basenames not starting with `[name].` or `[name]-`: restoring CSS
 *   `url()` assets deduplicated across builds swaps the source stem at the
 *   start of the emitted basename (see css-url-assets.ts), so any other
 *   placement or delimiter drops the hash from the restored sibling.
 * This is a guard against common mistakes, not full validation: function
 * patterns and array-shaped output are advanced config left to the user to
 * keep within these rules.
 */
export declare function findUnsupportedClientOutputFileNames(output: VinextBuildBundlerOptions["output"], assetsDir: string): string[];
export declare function createClientCodeSplittingConfig(clientManualChunks: (id: string) => string | undefined): {
  minSize: number;
  groups: ({
    name(moduleId: string): string | null;
  } | {
    name(moduleId: string): string | null;
    minSize: number;
  })[];
};
/**
 * Regex matching any {@link FRAMEWORK_PACKAGES} package inside `node_modules`.
 * Derived from the package list so the regex and {@link isRscFrameworkModule}
 * predicate can't drift.
 */
export declare const RSC_FRAMEWORK_CHUNK_TEST: RegExp;
export declare function isRscFrameworkModule(id: string): boolean;
/**
 * Keep virtual entry ids out of emitted RSC chunk filenames.
 *
 * Rolldown's entries-aware chunk names can contain the `\\0` virtual-id marker,
 * which is not a portable module-specifier or filesystem name. Preserve every
 * other character and remove both the printable and actual-NUL forms.
 */
export declare function sanitizeRscChunkFileName(name: string): string;
/**
 * Output config that isolates React (and the RSC flight runtime) into a
 * dedicated "framework" chunk in the RSC server build. See
 * {@link RSC_FRAMEWORK_CHUNK_TEST} for the motivation (issue #1549). Framework
 * modules that are only reachable through dynamic imports must stay out of the
 * eager framework chunk (issue #2073).
 */
export declare function createRscFrameworkChunkOutputConfig(): {
  sanitizeFileName: typeof sanitizeRscChunkFileName;
  codeSplitting: {
    groups: {
      name: string;
      test: RegExp;
      entriesAware: boolean;
    }[];
  };
};
/**
 * Returns Rolldown treeshake configuration for production client builds.
 *
 * The key optimization is moduleSideEffects: "no-external", which is supported
 * by Rolldown and provides the DCE benefits for barrel-exporting libraries. It
 * treats node_modules as side-effect-free while preserving side effects in
 * local code.
 */
export declare function getClientTreeshakeConfig(): {
  moduleSideEffects: "no-external";
};
type VinextBuildConfig = NonNullable<UserConfig["build"]>;
type VinextBuildBundlerOptions = NonNullable<VinextBuildConfig["rolldownOptions"]>;
export declare function getBuildBundlerOptions(build: UserConfig["build"] | undefined): VinextBuildBundlerOptions | undefined;
export declare function withBuildBundlerOptions(bundlerOptions: VinextBuildBundlerOptions): Partial<VinextBuildConfig>;
type VinextBuildOutput = Exclude<NonNullable<VinextBuildBundlerOptions["output"]>, readonly unknown[]>;
type VinextCodeSplittingConfig = Exclude<NonNullable<VinextBuildOutput["codeSplitting"]>, boolean>;
type ChunkFileNames = NonNullable<VinextBuildOutput["chunkFileNames"]>;
type ChunkFileNameFunction = Exclude<ChunkFileNames, string>;
/**
 * Keep vinext modules partitioned by the stage entries that actually use them.
 * Without an entry-aware catch-all, Rolldown may merge a small helper shared by
 * request/response entries into a response-heavy chunk; importing that helper
 * then evaluates React and renderer code on a request-stage cache hit.
 */
export declare function createMultiStageCodeSplittingConfig(existing: VinextBuildOutput["codeSplitting"]): VinextCodeSplittingConfig & {
  groups: NonNullable<VinextCodeSplittingConfig["groups"]>;
};
/**
 * Keep router stage chunks beside the server entry so their generated
 * `./vinext-client-assets.js` and deploy-filled cacheability externals continue
 * to resolve. Other chunks keep
 * the host's existing output pattern (or vinext's server-assets default).
 */
export declare function createMultiStageChunkFileNames(assetsDir: string, existing: VinextBuildOutput["chunkFileNames"]): ChunkFileNameFunction;
/**
 * The client environment builds after RSC and SSR, and Vite empties its
 * output directory first. A client output directory that is, or contains, a
 * server output directory would therefore delete the server build.
 */
export declare function assertClientOutDirIsSeparate(root: string, dirs: {
  clientOutDir?: string;
  rscOutDir?: string;
  ssrOutDir?: string;
}): void;
/**
 * Whether client output options have chunk groups (`codeSplitting.groups`,
 * `advancedChunks.groups` or `manualChunks`) other than vinext's own
 * `ownGroups`, whether they came from the user or another plugin. vinext's
 * client-reference route grouping is disabled in that case: a manual group can
 * move modules out of a route group's chunk, and that combination has been
 * seen to evaluate modules out of order and break hydration.
 */
export declare function hasUserClientChunkGroups(output: unknown, ownGroups: ReadonlySet<unknown>): boolean;
//#endregion