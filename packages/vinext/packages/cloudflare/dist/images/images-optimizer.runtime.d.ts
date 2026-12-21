import { ImageOptimizer } from "vinext/server/image-optimization";
//#region src/images/images-optimizer.runtime.d.ts
/** Options accepted by the optimizer factory (mirrors `ImagesOptimizerOptions`). */
type ImagesOptimizerOptions = {
  binding?: string;
};
declare const createCloudflareImageOptimizer: ({ env, options }: {
  env?: Record<string, unknown>;
  options?: ImagesOptimizerOptions;
}) => ImageOptimizer;
//#endregion
export { createCloudflareImageOptimizer as default };