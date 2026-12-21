//#region ../vinext/src/utils/protocol-headers.ts
/** Serialized middleware context (JSON) forwarded from dev server to RSC entry. */
const VINEXT_MW_CTX_HEADER = "x-vinext-mw-ctx";
/** URL-encoded JSON route params for build-time prerender renders. */
const VINEXT_PRERENDER_ROUTE_PARAMS_HEADER = "x-vinext-prerender-route-params";
/** Indicates a build-time prerender render is probing whether a route can be static. */
const VINEXT_PRERENDER_SPECULATIVE_HEADER = "x-vinext-prerender-speculative";
/** Logical hostname carried only by authenticated Node revalidation loopbacks. */
const VINEXT_REVALIDATE_HOST_HEADER = "x-vinext-revalidate-host";
/** Comma-separated list of header names that middleware wants to override. */
const MIDDLEWARE_OVERRIDE_HEADERS = "x-middleware-override-headers";
/** Carries cookies set by middleware for same-render reads. */
const MIDDLEWARE_SET_COOKIE_HEADER = "x-middleware-set-cookie";
/** Skip-middleware signal. */
const MIDDLEWARE_SKIP_HEADER = "x-middleware-skip";
//#endregion
export { MIDDLEWARE_OVERRIDE_HEADERS, MIDDLEWARE_SET_COOKIE_HEADER, MIDDLEWARE_SKIP_HEADER, VINEXT_MW_CTX_HEADER, VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SPECULATIVE_HEADER, VINEXT_REVALIDATE_HOST_HEADER };
