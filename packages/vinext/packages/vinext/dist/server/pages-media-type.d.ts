//#region src/server/pages-media-type.d.ts
/**
 * Shared media-type helpers and body-parse error for Pages API routes.
 *
 * Used by both api-handler.ts (Pages Router dev/prod with Node.js req/res) and
 * pages-node-compat.ts (Pages Router fetch-based facade for Cloudflare Workers).
 */
export declare class PagesBodyParseError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number);
}
export declare function isJsonMediaType(mediaType: string): boolean;
/** A `TextDecoder`-shaped decoder for one request body. */
export type PagesBodyDecoder = {
  decode(input?: Uint8Array, options?: {
    stream?: boolean;
  }): string;
};
/**
 * Resolve the media type and body decoder for a Pages API request, matching
 * Next.js `parseBody()`: a malformed Content-Type is treated as `text/plain`,
 * the body is decoded with its `charset` (UTF-8 by default), and a charset that
 * can't be decoded is rejected with `400 Invalid body`.
 *
 * Next.js decodes through raw-body with iconv-lite 0.4, which vinext bundles
 * at the same version. It is loaded only for non-UTF-8 charsets: `TextDecoder`
 * decodes UTF-8 identically, BOM stripping included, and keeps iconv-lite's
 * encoding tables out of the startup path.
 */
export declare function createPagesBodyDecoder(contentType: string | null | undefined): Promise<{
  mediaType: string;
  decoder: PagesBodyDecoder;
}>;
//#endregion