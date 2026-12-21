import { PathKey } from "../utils/path-to-regexp.js";
//#region src/config/config-source.d.ts
export type CompiledConfigSource = {
  re: RegExp;
  /** Keys in capture-group order; unnamed groups have numeric names. */
  keys: PathKey[];
};
/**
 * Why `source` is not a valid redirects/rewrites/headers source, or null.
 * Mirrors the source checks in Next.js's checkCustomRoutes, which fail the
 * build; config loading calls this to do the same.
 *
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/lib/load-custom-routes.ts
 */
export declare function configSourceError(source: unknown): string | null;
export declare function compileConfigSource(source: string): CompiledConfigSource | null;
/**
 * Match a Next.js config source (from redirects/rewrites/headers) against a
 * pathname. Returns the named params or null.
 *
 * Unnamed groups are dropped, as Next.js does with `removeUnnamedParams`.
 * Repeated params (`:path*`, `:path+`) keep the captured string (`a/b`), and
 * an optional param that did not match is `""`.
 */
export declare function matchConfigPattern(pathname: string, pattern: string): Record<string, string> | null;
/**
 * matchConfigPattern, also reporting the optional params that did not match.
 * Next.js leaves those out of its params entirely.
 */
export declare function execConfigSource(pathname: string, source: string): {
  params: Record<string, string>;
  unmatched: string[];
} | null;
//#endregion