import { RequestContext } from "../config/request-context.js";
import { BasePathMatchState, RedirectMatch } from "../config/config-matchers.js";
import { ClientRedirect } from "./client-redirects.js";
//#region src/client/client-redirect-matcher.d.ts
/**
 * Resolve the first matching client-safe redirect. A matching server-owned
 * rule stops client evaluation and returns null so a later client-safe rule
 * cannot take its place. The navigation then continues as it does in Next.js,
 * which never resolves config redirects in the browser: a document request (or
 * a data request that falls back to one) reaches the server rule, while a page
 * without data fetching renders without it.
 */
export declare function matchClientRedirect(pathname: string, redirects: ClientRedirect[], context: RequestContext, basePathState: BasePathMatchState): RedirectMatch | null;
//#endregion