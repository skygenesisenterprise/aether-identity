import { BuildManifestChunk } from "./lazy-chunks.js";
//#region src/utils/client-build-manifest.d.ts
type ClientBuildManifest = Record<string, BuildManifestChunk>;
export declare function readClientBuildManifest(manifestPath: string): ClientBuildManifest | undefined;
export declare function findClientEntryFileFromManifest(buildManifest: ClientBuildManifest, assetBase: string): string | undefined;
export declare function findPagesClientEntryFileFromManifest(buildManifest: ClientBuildManifest, assetBase: string): string | undefined;
/** Whether a build-manifest entry is the Pages Router client entry. */
export declare function isPagesClientEntryChunk(key: string, entry: BuildManifestChunk): boolean;
export declare function findClientEntryFile(options: {
  buildManifest?: ClientBuildManifest;
  clientDir: string;
  assetsSubdir: string;
  assetBase: string;
}): string | undefined;
export declare function findPagesClientEntryFile(options: {
  buildManifest?: ClientBuildManifest;
  clientDir: string;
  assetsSubdir: string;
  assetBase: string;
}): string | undefined;
//#endregion