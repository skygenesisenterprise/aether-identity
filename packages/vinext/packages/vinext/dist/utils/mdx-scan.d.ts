//#region src/utils/mdx-scan.d.ts
/** Module-level cache for hasMdxFiles — avoids re-scanning per Vite environment. */
export declare const mdxScanCache: Map<string, boolean>;
/**
 * Check if the project has .mdx files in app/ or pages/ directories.
 */
export declare function hasMdxFiles(root: string, appDir: string | null, pagesDir: string | null): boolean;
/**
 * Whether page extensions discover MDX sources, including compound extensions
 * such as `page.mdx`.
 */
export declare function pageExtensionsIncludeMdx(pageExtensions: readonly string[]): boolean;
/**
 * Load a reader that keeps only the ESM of an MDX module, so the JavaScript
 * export helpers can read it. It takes the ESM nodes from the MDX parser that
 * `@mdx-js/rollup` compiles with, resolved beside the plugin vinext
 * auto-injects or one the app installs, or from the app itself. Returns null
 * when that parser isn't installed.
 */
export declare function loadMdxEsmReader(root: string): Promise<((source: string) => string) | null>;
//#endregion