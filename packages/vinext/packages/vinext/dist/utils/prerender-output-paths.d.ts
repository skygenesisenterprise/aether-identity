//#region src/utils/prerender-output-paths.d.ts
/**
 * A prerendered URL with a `.` or `..` segment, which `posix.normalize` would
 * resolve to another path; a `..` segment can climb out of the output
 * directory. Next.js's `normalizePagePath` throws the same message, which
 * fails `next build` in every output mode.
 */
export declare class PagePathMismatchError extends Error {}
/** Throw a {@link PagePathMismatchError} when `urlPath` has a dot segment. */
export declare function assertNormalizedPagePath(urlPath: string): void;
/**
 * Determine the HTML output file path for a prerendered URL.
 * Respects trailingSlash config.
 */
export declare function getOutputPath(urlPath: string, trailingSlash: boolean, basePath?: string): string;
/** Determine the Flight payload path for a prerendered App Router URL. */
export declare function getRscOutputPath(urlPath: string, options?: {
  mode: "default" | "export";
  trailingSlash: boolean;
  basePath?: string;
}): string;
/** Determine the binary artifact path for a prerendered App Route response. */
export declare function getAppRouteOutputPath(urlPath: string): string;
//#endregion