//#region src/config/destination-params.d.ts
/**
 * Destination param substitution for next.config.js redirects and rewrites.
 *
 * Kept free of server-only imports so the Pages Router client can apply simple
 * beforeFiles rewrites with exactly the same substitution as the server.
 */
/**
 * Substitute all matched route params into a redirect/rewrite destination.
 *
 * Handles repeated params (e.g. `/api/:id/:id`) and catch-all suffix forms
 * (`:path*`, `:path+`) in a single pass. Unknown params are left intact.
 *
 * Query substitution follows how Next.js consumes each destination kind:
 *
 * - A rewrite's query is parsed into an object before substitution, so the
 *   target sees each param verbatim as one value. vinext encodes the whole
 *   value so it round-trips back to that verbatim string.
 * - A redirect's query is emitted as Location text with params inserted
 *   verbatim, so an already percent-encoded capture is decoded once by the
 *   client. vinext inserts redirect params verbatim too.
 *
 * A rewrite's absolute destination is proxied server-side, so params in its
 * authority (`https://:tenant.example.com/`) are percent-encoded, keeping the
 * `%XX` escapes a raw path capture already carries. A decoded `has` capture
 * carrying `#`, `/`, `?`, `@` or `:` then makes the host invalid instead of
 * moving the proxy to another host. Next.js substitutes the hostname verbatim
 * and can be retargeted this way; vinext is stricter. Params in a rewrite's
 * path follow substituteRewritePath.
 *
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/server/server-route-utils.ts
 */
export declare function substituteDestinationParams(destination: string, params: Record<string, string>, kind: "redirect" | "rewrite"): string;
/**
 * Split a redirect destination's query into parts before substituting params,
 * as Next.js's prepareDestination parses the template query first. Each part
 * is `[key, keyText, valueText]`: the texts are the part's template text with
 * params substituted verbatim (`valueText` is `null` without an `=`), and
 * `key` is the decoded key, used only to match request params. Keeping these
 * boundaries means a param containing `&` stays one value when the request
 * query is merged in.
 *
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
 */
export declare function substituteRedirectDestinationQuery(destination: string, params: Record<string, string>): RedirectDestinationQueryPart[];
export type RedirectDestinationQueryPart = [key: string, keyText: string, valueText: string | null];
//#endregion