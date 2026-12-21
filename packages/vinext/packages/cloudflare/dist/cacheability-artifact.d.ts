import { CacheabilityManifest } from "vinext/internal/server/cacheability-manifest";
//#region src/cacheability-artifact.d.ts
export type CloudflareDeploymentTool = "cf" | "wrangler";
/**
 * Write the version-specific manifest into the built Worker artifact.
 * The application build already imports this stable module asset, so the
 * completed dist directory remains the exact input to the final upload.
 *
 * App Router builds also emit the request stage's projection module. It
 * carries the App page routes that can admit a query-free entry, so the
 * request stage can strip the query from those dispatches without loading the
 * full manifest.
 */
export declare function writeCacheabilityManifestArtifact(root: string, configuredPath: string | undefined, manifest: CacheabilityManifest, deploymentTool?: CloudflareDeploymentTool): string;
//#endregion