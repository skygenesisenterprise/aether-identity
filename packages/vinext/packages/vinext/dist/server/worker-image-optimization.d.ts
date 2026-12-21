import { VinextAssetFetcher } from "./multi-stage.js";
import { ImageConfig, ImageOptimizationSignal } from "./image-optimization.js";
//#region src/server/worker-image-optimization.d.ts
export type WorkerImageSourceOptions = {
  assets: VinextAssetFetcher;
  basePath: string;
  assetPathPrefix: string;
  clientBuildFiles: ReadonlySet<string>;
  /**
   * Run `sourceRequest`, a GET without the caller's headers, through the
   * application pipeline and return the public file it selects with a 2xx
   * outcome, or null.
   */
  fetchPublicFile(sourceRequest: Request): Promise<Response | null>;
};
/**
 * Fetch a local image source. Build output is fetched from the asset binding,
 * which serves it before the Worker and its middleware. Any other source is
 * served only when the application pipeline selects a public file for it.
 */
export declare function fetchWorkerImageSource(imageUrl: string, request: Request, options: WorkerImageSourceOptions): Promise<Response>;
/**
 * Give a public-file source the Cache-Control middleware or `headers()` staged
 * for it, which a direct request receives in place of the asset default and
 * Next.js' internal source fetch reads.
 */
export declare function withStagedCacheControl(asset: Response, cacheControl: string | null): Response;
/**
 * Return the public file a framework static-file signal selects, provided the
 * pipeline answered with a body-bearing 2xx outcome. The file is fetched with middleware's
 * request header overrides, as resolveStaticAssetSignal fetches it, and keeps
 * the Cache-Control the pipeline staged.
 */
export declare function fetchSignalledPublicFile(response: Response, sourceRequest: Request, assets: VinextAssetFetcher): Promise<Response> | null;
/**
 * Serve the App Router image endpoint once the request handler admitted it
 * through middleware and rewrites. Config and middleware response headers are
 * sent with the image, as Next.js does.
 */
export declare function serveWorkerImageOptimization(request: Request, signal: ImageOptimizationSignal, allowedWidths: number[] | undefined, imageConfig: ImageConfig | undefined, options: WorkerImageSourceOptions): Promise<Response>;
//#endregion