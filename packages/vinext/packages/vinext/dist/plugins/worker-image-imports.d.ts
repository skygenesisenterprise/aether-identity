import { Plugin } from "vite";
//#region src/plugins/worker-image-imports.d.ts
export declare const WORKER_IMAGE_METADATA_PREFIX = "\0vinext-worker-image-meta:";
/**
 * Preserve Next.js's StaticImageData shape for dynamic image imports inside
 * Vite worker graphs. Worker builds use their own plugin container, so the
 * top-level vinext:image-imports plugin cannot perform this transform.
 */
export declare function createWorkerImageImportsPlugin(options?: {
  deploymentId?: string;
}): Plugin;
//#endregion