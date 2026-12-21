import { Route } from "../routing/pages-router.js";
import { CachedPagesValue, CachedRedirectValue } from "../shims/cache-handler.js";
import { ISRCacheEntry, IsrWritePolicy } from "./isr-cache.js";
import { PagesPreviewData } from "./pages-preview.js";
import { PagesGetInitialPropsRouter } from "./pages-get-initial-props.js";
import { PagesGsspResponse, PagesI18nRenderContext, PagesNextDataExtras } from "./pages-page-response.js";
import { ReactNode } from "react";
//#region src/server/pages-page-data.d.ts
export type PagesRedirectResult = {
  destination: string;
  permanent?: boolean;
  statusCode?: number;
  basePath?: boolean;
};
export type ResolvedPagesRedirect = {
  destination: string;
  statusCode: number;
  basePath?: boolean;
};
export type PagesStaticPathsEntry = string | {
  params?: Record<string, unknown>;
  locale?: string;
};
type PagesStaticPathsResult = {
  fallback?: boolean | "blocking";
  paths?: PagesStaticPathsEntry[];
};
type PagesPagePropsResult = {
  props?: Record<string, unknown> | Promise<Record<string, unknown>>;
  redirect?: PagesRedirectResult;
  notFound?: boolean;
  revalidate?: unknown;
};
export declare function assertPages404DoesNotReturnNotFound(routePattern: string, result: Pick<PagesPagePropsResult, "notFound"> | null | undefined): void;
/**
 * Next.js preserves an omitted/false Pages `revalidate` result as an indefinite
 * cache lifetime. The one-year sentinel is only an HTTP Cache-Control detail;
 * storing it as a revalidation deadline would incorrectly regenerate static
 * pages after one year.
 *
 * Next.js source:
 * - packages/next/src/server/render.tsx (`metadata.cacheControl`)
 * - packages/next/src/server/route-modules/pages/pages-handler.ts
 */
/**
 * Next.js renders a shared getStaticProps status page (/404, /500) for its own
 * pathname, never for the request that reached it. Only the original
 * request's trailing slash carries over under `trailingSlash`, read before
 * rewrites and locale stripping.
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/server/route-modules/pages/pages-handler.ts
 */
export declare function resolvePagesStatusPageRenderPath(statusPathname: string, trailingSlash: boolean, requestPathname: string): string;
export declare function resolvePagesRevalidateSeconds(result: PagesPagePropsResult, routeUrl?: string): number | false;
type PagesMutableGsspResponse = {
  headersSent: boolean;
} & PagesGsspResponse;
type PagesGsspContextResponse = {
  req: unknown;
  res: PagesMutableGsspResponse;
  responsePromise: Promise<Response>;
};
type PagesRenderProps = Record<string, unknown> & {
  pageProps?: unknown;
};
/**
 * Merge gSP/gSSP data into the custom App's raw pageProps value.
 *
 * Next.js deliberately uses Object.assign rather than object spread, so
 * enumerable keys from arrays and primitive wrapper objects are retained.
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/server/render.tsx
 */
export declare function mergePagesDataProps(appPageProps: unknown, dataProps: unknown): Record<string, unknown>;
export type PagesPageModule = {
  default?: unknown;
  getStaticPaths?: (context: {
    locales: string[];
    defaultLocale: string;
  }) => Promise<PagesStaticPathsResult> | PagesStaticPathsResult;
  /**
   * Pages Router data-fetching context.
   *
   * `params` is `null` for non-dynamic routes (no `[param]` segments) to
   * match Next.js. User code typically falls back via `params || null`, so
   * passing `null` (rather than `{}`) is required for the value to be
   * observable as `null` once the data flows through to the page props.
   *
   * See: test/e2e/edge-pages-support/index.test.ts in Next.js for the
   * authoritative assertion (`expect(props.params).toBe(null)`).
   */
  getServerSideProps?: (context: {
    params: Record<string, unknown> | null;
    req: unknown;
    res: PagesMutableGsspResponse;
    query: Record<string, unknown>;
    resolvedUrl: string;
    locale?: string;
    locales?: string[];
    defaultLocale?: string;
    draftMode?: true;
    preview?: true;
    previewData?: PagesPreviewData;
  }) => Promise<PagesPagePropsResult> | PagesPagePropsResult;
  getStaticProps?: (context: {
    params: Record<string, unknown> | null;
    locale?: string;
    locales?: string[];
    defaultLocale?: string;
    draftMode?: true;
    preview?: true;
    previewData?: PagesPreviewData;
    /**
     * Indicates why `getStaticProps` was invoked.
     *
     * - `"build"`: initial build-time prerender (before runtime traffic).
     * - `"on-demand"`: triggered by `res.revalidate()` from an API route.
     * - `"stale"`: stale-while-revalidate background regeneration.
     *
     * Mirrors Next.js `render.tsx`'s `revalidateReason` on the
     * `GetStaticPropsContext` type — see
     * `.nextjs-ref/packages/next/src/types.ts`.
     */
    revalidateReason?: "build" | "on-demand" | "stale";
  }) => Promise<PagesPagePropsResult> | PagesPagePropsResult;
};
export type ResolvePagesPageDataOptions = {
  applyRequestContexts: () => void;
  basePath?: string;
  /**
   * When true, this is a `/_next/data/<buildId>/<page>.json` request. Callers
   * that respond with a JSON envelope (`{ pageProps }`) instead of HTML must
   * bypass the HTML ISR cache: a cached HTML body cannot be reshaped into the
   * expected JSON shape, and storing JSON in the HTML cache would corrupt
   * subsequent HTML hits. Next.js handles this the same way — see
   * `isNextDataRequest` checks in `packages/next/src/server/base-server.ts`.
   */
  isDataReq?: boolean;
  err?: unknown;
  createGsspReqRes: () => PagesGsspContextResponse;
  /** The req/res for a stale regeneration's render; defaults to `createGsspReqRes`. */
  createRegenerationReqRes?: () => PagesGsspContextResponse;
  createAppTree?: (props: Record<string, unknown>) => ReactNode;
  createPageElement: (props: Record<string, unknown>) => ReactNode;
  fontLinkHeader: string;
  i18n: PagesI18nRenderContext;
  /** Build-time default locale, which can differ from a domain's render default. */
  staticPathsDefaultLocale?: string;
  isrCacheKey: (router: string, pathname: string) => string;
  isrGet: (key: string) => Promise<ISRCacheEntry | null>;
  hasPrerenderedPages?: boolean;
  isrSet: (key: string, data: CachedPagesValue | CachedRedirectValue | null, policy: IsrWritePolicy) => Promise<void>;
  expireSeconds?: number;
  /**
   * When true, this dispatch corresponds to a build-time prerender (the
   * `vinext` build phase fetches each statically generated page through the
   * production server). Maps to `revalidateReason: "build"` when
   * `getStaticProps` is invoked. Mirrors Next.js's
   * `renderOpts.isBuildTimePrerendering` flag — see
   * `.nextjs-ref/packages/next/src/server/render.tsx`.
   */
  isBuildTimePrerendering?: boolean;
  validatePropsSerialization?: boolean;
  /**
   * When true, this dispatch was triggered by an on-demand revalidation
   * request (e.g. `res.revalidate()` in a Pages Router API route, or an
   * equivalent webhook). Maps to `revalidateReason: "on-demand"` when
   * `getStaticProps` is invoked, and bypasses the fresh/stale cache-hit
   * short-circuits so the entry is regenerated synchronously. Mirrors Next.js's
   * `renderOpts.isOnDemandRevalidate` flag — see
   * `.nextjs-ref/packages/next/src/server/render.tsx`.
   *
   * The page handler sets this only when the incoming request's
   * `x-prerender-revalidate` header (`PRERENDER_REVALIDATE_HEADER`) *equals* the
   * process revalidate secret that `res.revalidate()` attaches to its internal
   * request (`isOnDemandRevalidateRequest`). It is never set on mere header
   * presence — see the security note in `isr-cache.ts`.
   */
  isOnDemandRevalidate?: boolean;
  /**
   * When true alongside an authenticated on-demand request, return a
   * successful 404 no-op if no cache entry exists instead of generating a new
   * fallback path. Mirrors Next.js `unstable_onlyGenerated`.
   */
  revalidateOnlyGenerated?: boolean;
  /**
   * Set when a cache adapter regenerates an entry it stores for this build.
   * The stored entry proves the path was admitted, so `getStaticPaths()` is
   * skipped as it is for an entry read through `isrGet`.
   */
  regeneratesStoredEntry?: boolean;
  previewData?: PagesPreviewData | false;
  /**
   * The deployment ID used for deployment-skew protection. When set, it is
   * included as `x-nextjs-deployment-id` on all `_next/data` responses
   * (success, redirect, notFound). Mirrors Next.js pages-handler.ts behavior.
   * Typically sourced from `process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID`.
   */
  deploymentId?: string;
  htmlLimitedBots?: string;
  pageModule: PagesPageModule;
  AppComponent?: unknown;
  /** The request-scoped `next/router` server instance when available. */
  router?: PagesGetInitialPropsRouter;
  params: Record<string, unknown>;
  query: Record<string, unknown>;
  asPath?: string;
  resolvedUrl?: string;
  route: Pick<Route, "isDynamic">;
  routePattern: string;
  routeUrl: string;
  /**
   * Filesystem-route identity used for Pages ISR reads and writes. Error pages
   * render against the original request URL but cache under /404, /500, or
   * /_error, matching Next.js's error-page cache-key override.
   */
  isrCachePathname?: string;
  runInFreshUnifiedContext: <T>(callback: () => Promise<T>) => Promise<T>;
  safeJsonStringify: (value: unknown) => string;
  sanitizeDestination: (destination: string) => string;
  scriptNonce?: string;
  statusCode?: number;
  /** Request-local headers inherited when rendering a source page's notFound result. */
  notFoundSourceHeaders?: Record<string, string | number | boolean | string[]>;
  triggerBackgroundRegeneration: (key: string, renderFn: () => Promise<void>, errorContext?: {
    routerKind: "Pages Router";
    routePath: string;
    routeType: "render";
  }) => void;
  /**
   * Render the whole document for regenerated props and store it as the ISR
   * entry, through the same pipeline (and with the same cache write) as a
   * foreground MISS. Next.js re-runs its full render on regeneration too;
   * resolves once the entry is written.
   */
  renderIsrDocument: (input: {
    documentReqRes: PagesGsspContextResponse;
    expireSeconds: number | undefined;
    pageProps: Record<string, unknown>;
    props: Record<string, unknown>;
    revalidateSeconds: number | false;
  }) => Promise<void>;
  nextData?: PagesNextDataExtras;
  /**
   * The request's User-Agent string. When this matches a known crawler/bot
   * pattern, ISR cache-HIT and cache-STALE responses receive an ETag header
   * for consistency with the fresh-MISS path (which also attaches an ETag for
   * bot UAs via `renderPagesPageResponse`). See the divergence note in
   * `pages-page-response.ts` for why UA-gating is used instead of Next.js's
   * `isDynamic` check.
   */
  userAgent?: string;
  /**
   * The incoming request's `If-None-Match` header value. When the cached HTML
   * ETag matches (weak-ETag semantics), the ISR cache-HIT or cache-STALE
   * response is a `304 Not Modified` with no body.
   */
  ifNoneMatch?: string;
  /**
   * The incoming request's `If-Modified-Since` header value. As in Next.js,
   * which gives a page no Last-Modified, a request with it gets the page.
   */
  ifModifiedSince?: string;
  /**
   * The incoming request's `Cache-Control` header value. When it contains
   * `no-cache`, the 304 short-circuit is skipped and a full response is
   * returned — mirroring the `fresh` package used by Next.js.
   */
  requestCacheControl?: string;
};
type ResolvePagesPageDataRenderResult = {
  kind: "render";
  documentReqRes: PagesGsspContextResponse | null;
  gsspRes: PagesGsspResponse | null;
  isrRevalidateSeconds: number | false | null;
  isrExpireSeconds?: number;
  pageProps: Record<string, unknown>;
  props: PagesRenderProps;
  /**
   * True when `getStaticPaths` returned `fallback: true` AND the requested path
   * is not in the pre-rendered list. The caller renders a loading shell with
   * empty props and `useRouter().isFallback === true` (matching Next.js's
   * `render.tsx` — `getStaticProps` is skipped on the fallback render).
   */
  isFallback: boolean;
};
type ResolvePagesPageDataResponseResult = {
  kind: "response";
  response: Response;
  /** False when an on-demand request must be reported as a failed revalidation. */
  onDemandRevalidateSuccess?: boolean;
};
type ResolvePagesPageDataNotFoundResult = {
  kind: "notFound";
  /** Headers set by getServerSideProps before it returned notFound. */
  responseHeaders?: Record<string, string | number | boolean | string[]>;
  /** Current getStaticProps cache lifetime, when this is an SSG result. */
  revalidateSeconds?: number | false;
  expireSeconds?: number;
  cacheState?: "MISS" | "HIT" | "STALE";
};
type ResolvePagesPageDataResult = ResolvePagesPageDataRenderResult | ResolvePagesPageDataResponseResult | ResolvePagesPageDataNotFoundResult;
/**
 * Write a Pages res header the way Node sends it: an array sends one header
 * line per item, so `[]` sends none.
 */
export declare function setPagesResponseHeader(headers: Headers, name: string, value: string | number | boolean | string[]): void;
export declare function mergePagesNotFoundSourceHeaders(response: Response, sourceHeaders: Record<string, string | number | boolean | string[]> | undefined): Response;
/** Validate and normalize the redirect metadata returned by gSP/gSSP. */
export declare function resolvePagesRedirect(redirect: PagesRedirectResult, options: {
  method: "getStaticProps" | "getServerSideProps";
  routeUrl: string;
  sanitizeDestination: (destination: string) => string;
}): ResolvedPagesRedirect;
export declare function resolvePagesRedirectLocation(redirect: ResolvedPagesRedirect, configuredBasePath?: string): string;
export declare function buildPagesRedirectProps(redirect: ResolvedPagesRedirect, props: PagesRenderProps): PagesRenderProps;
/**
 * Marks a plain 500 for a page that could not render, so the prerenderer can
 * tell it apart from the custom `/500` page answering with its own status.
 */
export declare function markPagesPrerenderRenderError(headers: Headers): void;
/**
 * Compare a `getStaticPaths` entry against the actual request params.
 *
 * Handles both shapes Next.js allows:
 *   - { params: { ... } }
 *   - "string-path"
 *
 * For a string entry, compare the entry against the current request URL using
 * the shared `normalizeStaticPathname` helper from
 * `../routing/route-pattern.ts` (which mirrors the Next.js
 * `removeTrailingSlash` behaviour in
 * `.nextjs-ref/packages/next/src/build/static-paths/pages.ts`). For an object
 * entry with a missing `params` key, return false rather than throwing — the
 * caller will respond with a 404 just like Next.js does for unlisted paths.
 */
export type PagesRouteParam = {
  key: string;
  repeat: boolean;
  optional: boolean;
};
export declare function getPagesRouteParams(routePattern: string): PagesRouteParam[];
export declare function matchesPagesStaticPath(pathEntry: PagesStaticPathsEntry, params: Record<string, unknown>, routeParams: PagesRouteParam[], routeUrl: string, i18n?: Pick<PagesI18nRenderContext, "locale" | "locales" | "defaultLocale">): boolean;
export declare function resolvePagesPageData(options: ResolvePagesPageDataOptions): Promise<ResolvePagesPageDataResult>;
//#endregion