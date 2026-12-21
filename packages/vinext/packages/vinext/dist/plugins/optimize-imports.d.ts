import { ResolvedNextConfig } from "../config/next-config.js";
import { Plugin } from "vite";
//#region src/plugins/optimize-imports.d.ts
type BarrelExportEntry = {
  source: string;
  isNamespace: boolean;
  originalName?: string;
  /**
   * The outermost module on the way to `source` that RSC replaces with
   * references or wrappers because of its directive. RSC must import the name
   * from it instead.
   */
  rscBoundary?: string;
  /**
   * The same for SSR, where only "use server" and "use cache" modules are
   * replaced with references.
   */
  ssrBoundary?: string;
};
type BarrelExportMap = Map<string, BarrelExportEntry>;
/**
 * Packages whose barrel imports are automatically optimized.
 * Matches Next.js's built-in optimizePackageImports defaults plus vinext-specific
 * compatibility entries for radix-ui, @chakra-ui/react, and @heroui/react.
 * @see https://github.com/vercel/next.js/blob/9c31bbdaa/packages/next/src/server/config.ts#L1301
 */
export declare const DEFAULT_OPTIMIZE_PACKAGES: string[];
/**
 * Packages whose subpath imports (`pkg/Sub`) are also optimized, in the RSC
 * environment only. Their subpath entries are themselves barrels: heroui's
 * Toast imports `UNSTABLE_ToastQueue` from "react-aria-components/Toast", whose
 * other exports call createContext() at module scope and import "client-only"
 * (https://github.com/cloudflare/vinext/issues/4007). Like Next.js's default
 * Turbopack build, this drops the side-effect-free entry's "client-only"
 * import: server-safe exports work, and client components still fail when
 * their own modules are evaluated. SSR and the client keep the package's own
 * module graph, so context modules are never instantiated twice there.
 */
export declare const SUBPATH_OPTIMIZE_PACKAGES: string[];
export declare function createOptimizedImportSourceMatcher(packages: Iterable<string>, subpathPackages?: Iterable<string>): (code: string) => boolean;
/**
 * Build a map of exported names → source sub-module for a barrel package.
 *
 * Parses the barrel entry file AST and extracts the export map.
 * Handles: `export * as X from`, `export { A } from`, `import * as X; export { X }`,
 * and `export * from "./sub"` (recursively resolves wildcard re-exports).
 *
 * Returns null if `entryPath` is empty, the file cannot be read, or the file
 * has a parse error. Returns an empty map if the file is valid but exports
 * nothing.
 *
 * @param entryPath - Pre-resolved absolute path to the barrel entry file (the
 *   caller owns entry resolution + its caching), or null when it could not be
 *   resolved.
 */
export declare function buildBarrelExportMap(entryPath: string | null, readFile: (filepath: string) => Promise<string | null>, cache?: Map<string, BarrelExportMap>): Promise<BarrelExportMap | null>;
/**
 * Creates the vinext:optimize-imports Vite plugin.
 *
 * @param nextConfig - Resolved Next.js config (may be undefined before config hook runs).
 * @param getRoot - Returns the current project root (set by the vinext:config hook).
 */
export declare function createOptimizeImportsPlugin(getNextConfig: () => ResolvedNextConfig | undefined, getRoot: () => string): Plugin;
//#endregion