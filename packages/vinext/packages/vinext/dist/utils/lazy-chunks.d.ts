//#region src/utils/lazy-chunks.d.ts
/**
 * Build-manifest chunk metadata used to compute lazy chunks.
 */
export type BuildManifestChunk = {
  file: string;
  /** Source module id (or virtual id) of an entry chunk. */
  src?: string;
  /** Rolldown chunk name, independent of the configured output file name. */
  name?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
  assets?: string[];
};
/**
 * Compute the set of chunk filenames that are ONLY reachable through dynamic
 * imports (i.e. behind React.lazy(), next/dynamic, or manual import()).
 *
 * These chunks should NOT be modulepreloaded in the HTML — they will be
 * fetched on demand when the dynamic import executes.
 *
 * Algorithm: Starting from all entry chunks in the build manifest, walk the
 * static `imports` tree (breadth-first). Any chunk file NOT reached by this
 * walk is only reachable through `dynamicImports` and is therefore "lazy".
 *
 * The Pages Router client entry `import()`s every page and `_app`, but the
 * HTML for a page renders that page and `_app`, so their chunks are roots of
 * the walk too: Next.js emits their scripts in the initial HTML. Their own
 * dynamic imports (next/dynamic, React.lazy) stay lazy.
 *
 * @param buildManifest - Vite's build manifest (manifest.json), which is a
 *   Record<string, ManifestChunk> where each chunk has `file`, `imports`,
 *   `dynamicImports`, `isEntry`, and `isDynamicEntry` fields.
 * @returns Array of chunk filenames (e.g. "_next/static/mermaid-NOHMQCX5.js") that
 *   should be excluded from modulepreload hints.
 */
export declare function computeLazyChunks(buildManifest: Record<string, BuildManifestChunk>): string[];
/**
 * Compute the production preload files for each module referenced by a
 * `next/dynamic()` boundary.
 *
 * Next.js records module IDs during compilation, then resolves those IDs
 * against its react-loadable manifest at render time. Vinext's equivalent
 * source of truth is Vite's build manifest: each chunk lists the modules it
 * reaches through `dynamicImports`, and each dynamic entry lists the JS/CSS
 * files required to evaluate it.
 *
 * Note on shared chunks: a boundary's static-import tree (`collectStaticChunkFiles`)
 * can include chunks that the page entry ALSO loads eagerly (a shared vendor
 * chunk imported by both). Those files are intentionally NOT subtracted here, so
 * a rendered boundary may emit a `<link rel="modulepreload">` /
 * `<link rel="stylesheet">` for a chunk the page already modulepreloads. This
 * is harmless — matching module fetch modes lets the browser reuse the request,
 * and React's stylesheet resource model dedupes by href + precedence — and it
 * mirrors Next.js listing a module's full file set in its react-loadable
 * manifest. Subtracting the eager set would couple this to the entry's import
 * closure for no correctness gain.
 *
 * @returns A map keyed by root-relative module ID, with JS/CSS files that
 * should be preloaded when that dynamic boundary is rendered.
 */
export declare function computeDynamicImportPreloads(buildManifest: Record<string, BuildManifestChunk>): Record<string, string[]>;
/**
 * Give a module the preloads of a chunk that loads it. The client build
 * imports an App Router client reference through the module that registers it
 * (see build/client-reference-chunks.ts), so the build manifest keys that
 * module's chunk, not the reference's module a next/dynamic boundary names.
 *
 * @param aliases Module manifest key -> the file of the chunk that loads it.
 */
export declare function addDynamicImportPreloadAliases(preloads: Record<string, string[]>, buildManifest: Record<string, BuildManifestChunk>, aliases: Record<string, string>): void;
export declare function dynamicImportPreloadsWithBase(preloads: Record<string, string[]>, applyBase: (file: string) => string): Record<string, string[]>;
//#endregion