//#region src/routing/route-validation.d.ts
/**
 * Dynamic route validation and sorting adapted from Next.js' sorted-routes implementation.
 * Source:
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/sorted-routes.ts
 */
/**
 * Sort Next.js-format page paths (e.g. "/posts/[id]") into route-priority
 * order, matching Next.js' `getSortedRoutes`.
 */
export declare function getSortedRoutes(pages: readonly string[]): string[];
export declare function patternToNextFormat(pattern: string): string;
export declare function validateRoutePatterns(patterns: readonly string[]): void;
//#endregion