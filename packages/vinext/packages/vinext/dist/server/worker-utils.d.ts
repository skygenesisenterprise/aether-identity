//#region src/server/worker-utils.d.ts
export declare function finalizeMissingStaticAssetResponse(response: Response, missingBuildAsset: boolean): Response;
export declare function mergeHeaders(response: Response, extraHeaders: Record<string, string | string[]>, statusOverride?: number): Response;
/**
 * Merge middleware/config headers into a file served from the asset layer.
 * Its Cache-Control is only the layer's default (Workers Static Assets sends
 * `public, max-age=0, must-revalidate` with every file), so one set by
 * middleware or `headers()` wins, as Next.js's static file server sets its
 * own only when the response has none.
 */
export declare function mergeStaticFileHeaders(response: Response, extraHeaders: Record<string, string | string[]>, statusOverride?: number): Response;
export declare function resolveStaticAssetSignal(signalResponse: Response, options: {
  /** `requestHeaders` are the post-middleware request headers, when middleware set any. */
  fetchAsset(path: string, requestHeaders: Headers | null): Promise<Response>;
}): Promise<Response | null>;
/**
 * Retarget a Worker asset request without dropping its conditional/range
 * fields. `headers` replaces the source request's headers with middleware's
 * overrides, so a removed `Range` or replaced validator reaches the asset fetch.
 */
export declare function createStaticAssetRequest(assetPath: string, sourceRequest: Request, headers?: Headers | null): Request;
//#endregion