//#region src/server/app-ssr-stream.d.ts
type RscEmbedTransform = {
  /** UTF-8 bytes of the scripts for the chunks read since the last flush. */
  flush(): Uint8Array | null;
  finalize(): Promise<Uint8Array>;
  /** Resolves when all raw bytes from the embed stream have been read. */
  getRawBuffer(): Promise<ArrayBuffer>;
};
type ReplayableRscEmbedTransform = RscEmbedTransform & {
  /**
   * The embed stream again from its start, for a render that replaces one
   * that already read it, or null once its bytes are released. `keepOpen`
   * leaves it open after the last byte, like a PPR fallback shell's SSR
   * stream, whose omitted references stay suspended.
   */
  replay(options?: {
    keepOpen?: boolean;
  }): ReadableStream<Uint8Array> | null;
};
type RscEmbedTransformOptions = {
  /**
   * Mirror inline Flight chunks into Next.js's `self.__next_f` transport. A
   * function is checked at each flush; once it returns true, the chunks
   * already embedded are mirrored first.
   */
  mirrorNextFlight?: boolean | (() => boolean);
  scriptNonce?: string;
  getInitialNavigationCacheMetadata?: () => InitialNavigationCacheMetadata;
};
type HtmlInsertion = string | (() => string);
type InlineCssManifest = Record<string, string>;
export type InitialNavigationCacheMetadata = {
  kind: "dynamic" | "static";
  dynamicStaleTimeSeconds?: number;
  /**
   * Client reuse bound from the completed render's `cacheLife` — trustworthy
   * because the done-script is emitted only after the full RSC stream drains.
   */
  staleTimeSeconds?: number;
};
type InlineCssRewriteResult = {
  html: string;
  consumedPrependCss: boolean;
};
export declare function waitAtLeastOneReactRenderTask(): Promise<void>;
export declare function navigationRuntimeRscBootstrapExpression(): string;
export declare function createNavigationRuntimeRscMetadataScript(params: Record<string, string | string[]>, nav: {
  pathname: string;
  searchParams: [string, string][];
}, dynamicStaleTimeSeconds?: number, searchParamsFromBrowser?: boolean): string;
/**
 * The compatibility ID of the server rendering this page. The browser compares
 * RSC responses against it, so it is sent with the page rather than inlined
 * into the client bundle, where a per-build value would rename chunks on every
 * build. Static export skips the check, so its pages omit it.
 */
export declare function createNavigationRuntimeRscCompatibilityScript(): string;
/**
 * The query a client page read during SSR, for a render that turned dynamic
 * after its head told the browser to read the query from its own URL.
 */
export declare function createNavigationRuntimeRenderedSearchScript(search: string): string;
/**
 * Create a helper that progressively embeds RSC chunks as inline <script> tags.
 * The browser entry turns the embedded chunks back into Uint8Array data.
 */
export declare function createRscEmbedTransform(embedStream: ReadableStream<Uint8Array>, optionsOrNonce?: RscEmbedTransformOptions | string): ReplayableRscEmbedTransform;
export declare function rewriteInlineCssStylesheetLinks(html: string, inlineCssManifest: InlineCssManifest | undefined, prependCss: string, ssrScriptNonce: string | undefined): InlineCssRewriteResult;
/**
 * Create the tick-buffered HTML transform that injects RSC scripts between
 * React Fizz flush cycles without corrupting split HTML chunks.
 *
 * Two insertion points are supported in tandem:
 *
 *  - `injectHTML` is emitted immediately before `</head>`. This is where the
 *    bulk of vinext's head additions live (RSC navigation runtime metadata,
 *    bootstrap modulepreload, server-inserted HTML, font preloads, etc.).
 *  - `injectAfterHeadOpenHTML` is emitted immediately after the `<head ...>`
 *    opening tag so the content runs before any React-emitted resource
 *    hints. This is where inline `<Script strategy="beforeInteractive">`
 *    captures land so the no-flash dark-mode pattern works.
 *
 * Fallback behaviour differs by insertion point:
 *
 *  - `injectHTML` is emitted at end-of-stream by the `flush` handler when no
 *    chunk ever contained `</head>` — callers still see the payload on
 *    highly fragmented streams (just at the end of the body rather than in
 *    the head).
 *  - `injectAfterHeadOpenHTML` is silently dropped when `<head ...>` is not
 *    found in a discoverable chunk. Emitting it at end-of-stream would put
 *    it after the document body, defeating the point — the splice has to
 *    happen before resource hints to be useful, so the safer behaviour is
 *    to no-op and let the user-rendered Script (in its source-order
 *    position) ship as-is.
 */
export declare function createTickBufferedTransform(rscEmbed: RscEmbedTransform, injectHTML?: HtmlInsertion, injectAfterHeadOpenHTML?: HtmlInsertion, inlineCssManifest?: InlineCssManifest, inlineCssPrependCss?: string, inlineCssPrependFallbackHTML?: string, inlineCssScriptNonce?: string): TransformStream<Uint8Array, Uint8Array>;
//#endregion