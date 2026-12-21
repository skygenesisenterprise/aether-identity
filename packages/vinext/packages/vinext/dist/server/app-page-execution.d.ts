//#region src/server/app-page-execution.d.ts
export declare function tagAppPageMetadataError<T>(error: T): T;
export declare function tagAppPageSlotError<T>(error: T, layoutIndex: number, notFoundBoundary?: string): T;
export declare function tagAppPagePageError<T>(error: T): T;
export declare function tagAppPageLayoutError<T>(error: T, layoutIndex: number): T;
/**
 * The id of the not-found boundary that catches the route page's notFound():
 * the page-level boundary, or the segment one it passes the signal up to.
 */
export declare const APP_PAGE_NOT_FOUND_BOUNDARY_ID = "page";
export type AppPageSpecialError = {
  kind: "redirect";
  location: string;
  statusCode: number;
  type?: "push" | "replace";
  fromMetadata?: boolean;
} | {
  kind: "http-access-fallback";
  statusCode: number;
  fromMetadata?: boolean;
  /** Set when a parallel slot threw it: the layout rendering the outermost such slot. */
  slotLayoutIndex?: number;
  /**
   * Set when a route layout's own component threw it, above any slot that
   * did: the outermost such layout, whose boundary above catches it.
   */
  layoutIndex?: number;
  /**
   * Set when the render threw a copy nothing tagged: a server component
   * that a layout, the page or a template renders. The document's
   * fallback then finds out whether a layout's subtree threw it.
   */
  unattributed?: boolean;
};
export type AppPageFontPreload = {
  href: string;
  type: string;
};
type AppPageRscStreamCapture = {
  /** Stream for createFromReadableStream (SSR). Always set. */
  ssrStream: ReadableStream<Uint8Array>;
  /** When capturing, the combined embed+capture stream. handleSsr consumes this. */
  sideStream?: ReadableStream<Uint8Array>;
};
/**
 * Builds an RSC flight payload that encodes a `redirect()` as a React error
 * with the canonical `NEXT_REDIRECT;<type>;<url>;<status>;` digest. Mirrors
 * Next.js's behavior in `app-render.tsx generateDynamicFlightRenderResult`
 * where a redirect thrown during RSC rendering propagates through
 * `renderToFlightStream`'s `onError` handler and is serialized into the
 * stream — the HTTP response stays 200 because the redirect rides in the
 * flight body, not the status line.
 *
 * Returns a stream that the caller wraps in a 200 response with the standard
 * `text/x-component` content type. The client's `RedirectErrorBoundary`
 * decodes the digest and performs the navigation.
 */
type BuildRscRedirectFlightStream = (options: {
  digest: string;
}) => ReadableStream<Uint8Array>;
type BuildAppPageSpecialErrorResponseOptions = {
  /**
   * Optional configured basePath (e.g. "/blog"). When set, redirect Locations
   * pointing at app-internal paths get prefixed so callers see e.g.
   * `Location: /blog/about` for `redirect("/about")`. Mirrors Next.js's
   * `addPathPrefix(getURLFromRedirectError(err), basePath)` in app-render.tsx.
   * External URLs (those that resolve to a different origin than the request)
   * are left untouched.
   */
  basePath?: string;
  /**
   * Builds the RSC flight payload used when a redirect must be encoded inside
   * the response body instead of the status line — required for RSC navigations
   * and for `generateMetadata()` redirects (always 200, never 307). When
   * omitted, redirect responses fall back to the 307 + Location path; callers
   * that handle RSC requests must supply this.
   */
  buildRscRedirectFlightStream?: BuildRscRedirectFlightStream;
  clearRequestContext: () => void;
  /**
   * Drains and returns Set-Cookie header values that were accumulated during
   * this render via cookies().set() / cookies().delete(). Appended to redirect
   * responses so an auth flow that does `cookies().set("session", "...");
   * redirect("/")` preserves the cookie on the 307. Mirrors Next.js's
   * `appendMutableCookies(headers, requestStore.mutableCookies)` in
   * app-render.tsx. Only applied to redirect responses to match Next.js;
   * the http-access-fallback path leaves cookies to the rendered boundary.
   */
  getAndClearPendingCookies?: () => string[];
  isEdgeRuntime?: boolean;
  isRscRequest: boolean;
  middlewareContext?: {
    headers: Headers | null;
  };
  renderFallbackPage?: (statusCode: number) => Promise<Response | null>;
  request: Request;
  serveStreamingMetadata?: boolean;
  specialError: AppPageSpecialError;
};
export declare function resolveAppPageSpecialError(error: unknown): AppPageSpecialError | null;
/**
 * Resolve the special error that rejected an SSR shell. An error from the RSC
 * render reaches the shell decoded from its Flight digest, so whether
 * generateMetadata() threw it comes from the errors the RSC render threw with
 * that digest. When the page threw one too, the page's decides. An error a
 * client component threw during SSR is the page's, since generateMetadata()
 * runs only in the RSC render. A notFound() / forbidden() / unauthorized()
 * a parallel slot's page threw is caught above the layout rendering it,
 * unless the slot's own not-found catches its notFound() and every other copy
 * is the page's or another slot's. One a route layout threw is caught above
 * that layout, and the outermost such layout wins. A copy nothing tagged,
 * such as a template's or one from a component a layout or the page renders,
 * marks the error unattributed.
 */
export declare function resolveAppPageShellSpecialError(error: unknown, renderedSpecialErrors: readonly unknown[]): AppPageSpecialError | null;
/**
 * The parallel slot not-found boundaries that catch the `notFound()` that
 * rejected an SSR shell, or null when any copy the RSC render threw isn't
 * caught inside its slot. On the client, each slot's own not-found boundary
 * catches its signal while the rest of the route renders, as in Next.js,
 * which sends an empty error shell and renders them in the browser. A copy
 * no slot threw is caught by the page's boundary beside them when the page
 * threw it, including from a component the page renders, which nothing tags.
 * One a layout or a template threw renders outside the caught boundaries, so
 * the document's render from the same payload throws it again and takes the
 * fallback, which keeps it above the slot's layout (see
 * `resolveAppPageShellSpecialError`). Without a slot's, that fallback renders.
 */
export declare function resolveAppPageCaughtNotFoundBoundaries(error: unknown, renderedSpecialErrors: readonly unknown[]): readonly string[] | null;
/**
 * The response headers stored with a page's special-error entries: a
 * redirect's own `location`, not the response's, which middleware may have
 * replaced for this request.
 */
export declare function resolveAppPageSpecialErrorStoredHeaders(specialError: AppPageSpecialError, basePath: string | undefined): Record<string, string> | undefined;
export declare function buildAppPageSpecialErrorResponse(options: BuildAppPageSpecialErrorResponseOptions): Promise<Response>;
export declare function readAppPageBinaryStream(stream: ReadableStream<Uint8Array>): Promise<ArrayBuffer>;
export declare function bufferAppPageBinaryStream(stream: ReadableStream<Uint8Array>): Promise<ReadableStream<Uint8Array>>;
export declare function teeAppPageRscStreamForCapture(stream: ReadableStream<Uint8Array>, shouldCapture: boolean): AppPageRscStreamCapture;
export declare function buildAppPageFontLinkHeader(preloads: readonly AppPageFontPreload[] | null | undefined): string;
//#endregion