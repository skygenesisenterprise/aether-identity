//#region src/server/route-miss-response.d.ts
/**
 * Mark the 404 for params a `dynamicParams = false` route doesn't list, which
 * Next.js rejects while routing and serves as an unmatched URL. Its never-cache
 * policy can't be replaced by middleware or next.config headers: the request
 * stage reasserts it after config headers, and shared-cache admission never
 * stores it.
 */
export declare function markRouteMissResponse(response: Response): Response;
//#endregion