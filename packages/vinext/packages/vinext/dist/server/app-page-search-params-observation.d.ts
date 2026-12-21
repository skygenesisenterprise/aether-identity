import { ThenableParams, ThenableParamsObserver } from "../shims/thenable-params.js";
import { AppPageSearchParams } from "./app-page-head.js";
//#region src/server/app-page-search-params-observation.d.ts
type ClientPageSsrSearchParamsOptions = {
  isForceStatic?: boolean;
  isPprFallbackShell?: boolean;
};
/**
 * The observer a route's head hands generateMetadata() and generateViewport()
 * for `searchParams`, or none when a read doesn't count (`force-static`).
 */
export declare function createAppPageMetadataSearchParamsObserver(observe: boolean): ThenableParamsObserver | undefined;
export declare function makeObservedAppPageSearchParamsThenable(pageSearchParams: AppPageSearchParams): ThenableParams<AppPageSearchParams>;
/**
 * The `searchParams` a client page receives during SSR (see
 * `shims/client-page-root.tsx`). Its RSC payload carries no query, so this is
 * the only place a client page can read it on the server, and a read counts
 * like a server page's: the render is dynamic and won't be stored.
 *
 * `force-static` renders read an empty query, which isn't a read, and PPR
 * fallback shells keep their untracked query, so neither is observed.
 */
export declare function makeClientPageSsrSearchParamsThenable(searchParams: URLSearchParams, options: ClientPageSsrSearchParamsOptions): ThenableParams<AppPageSearchParams>;
/**
 * The client page `searchParams` of one SSR render, one promise per page,
 * keyed by the page's props object as the browser keys its own. React writes
 * `status` and `value` onto a promise it tracks, so a promise shared across
 * pages would show one page's `use()` to a sibling in SSR only.
 *
 * The cache lives in this render's navigation context and is dropped with it.
 */
export declare function createClientPageSsrSearchParamsSource(searchParams: URLSearchParams, options: ClientPageSsrSearchParamsOptions): (pageProps: object) => ThenableParams<AppPageSearchParams>;
//#endregion