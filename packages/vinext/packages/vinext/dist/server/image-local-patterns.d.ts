//#region src/server/image-local-patterns.d.ts
/**
 * `images.localPatterns` matching for the image optimization endpoint, kept
 * apart from the remote-pattern shim so the request path doesn't load its IP
 * parsing.
 */
export type LocalPattern = {
  pathname?: string;
  search?: string;
};
/**
 * Check whether a local URL matches a single local pattern.
 * Follows the same semantics as Next.js's matchLocalPattern().
 */
export declare function matchLocalPattern(pattern: LocalPattern, url: URL): boolean;
/**
 * Check whether a local URL matches any configured local pattern. Like
 * Next.js's hasLocalMatch(), an unset list allows every local URL.
 */
export declare function hasLocalMatch(localPatterns: LocalPattern[] | undefined, url: URL): boolean;
//#endregion