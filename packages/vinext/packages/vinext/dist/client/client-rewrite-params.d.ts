//#region src/client/client-rewrite-params.d.ts
/**
 * Whether a rewrite to `destination` appends the source `params` to its
 * query. Next.js does that when the destination's path, host and hash use
 * none of them, for each param its query does not already name; the Pages
 * router's sync rewrite path does not, so it defers these rewrites.
 */
export declare function clientRewriteAppendsParams(destination: string, params: Record<string, string>): boolean;
//#endregion