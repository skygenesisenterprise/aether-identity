import { VinextLinkPrefetchRoute, VinextPagesLinkPrefetchRoute } from "../../client/vinext-next-data.js";
//#region src/shims/internal/hybrid-client-route-owner-direct.d.ts
export type HybridClientOwner = "app" | "document" | "pages";
type HybridClientRouteMatches = {
  appMatch: VinextLinkPrefetchRoute | null;
  /** A Pages Router URL under `/api`, which only API routes serve. */
  pagesApiRequest: boolean;
  pagesMatch: VinextPagesLinkPrefetchRoute | null;
};
declare global {
  interface Window {
    __VINEXT_APP_ROUTE_HANDLERS__?: VinextLinkPrefetchRoute[];
    __VINEXT_LINK_PREFETCH_ROUTES__?: VinextLinkPrefetchRoute[];
    __VINEXT_PAGES_LINK_PREFETCH_ROUTES__?: VinextPagesLinkPrefetchRoute[];
  }
}
export declare function resolveSameOriginAppPathname(href: string, basePath: string): string | null;
export declare function matchDirectHybridClientRoutes(href: string, basePath: string): HybridClientRouteMatches;
export declare function resolveMatchedHybridClientRouteOwner({ appMatch, pagesApiRequest, pagesMatch }: HybridClientRouteMatches): HybridClientOwner | null;
export declare function resolveDirectHybridClientRouteOwner(href: string, basePath: string): HybridClientOwner | null;
//#endregion