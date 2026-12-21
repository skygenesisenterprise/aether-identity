//#region src/server/implicit-tags.d.ts
type AppCacheLeafKind = "page" | "route";
/**
 * The implicit tags of Next.js' `generateStaticParams` work store: the route's
 * page or route handler and its layouts, without a request pathname.
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/static-paths/app.ts
 */
export declare function buildAppStaticParamsTags(routeSegments: readonly string[], leafKind?: AppCacheLeafKind): string[];
export declare function buildAppPageTags(cleanPathname: string, extraTags: string[], routeSegments: readonly string[]): string[];
export declare function buildPageCacheTags(pathname: string, extraTags: string[], routeSegments: string[], leafKind: AppCacheLeafKind): string[];
//#endregion