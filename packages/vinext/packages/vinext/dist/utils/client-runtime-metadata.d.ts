import { ClientReferenceChunks } from "./client-reference-chunks.js";
//#region src/utils/client-runtime-metadata.d.ts
type ClientRuntimeMetadata = {
  clientEntryFile?: string;
  appBootstrapPreinitModules?: string[];
  appBootstrapPreloadModules?: string[];
  appRouteManifestModule?: string;
  appClientReferenceChunks?: ClientReferenceChunks;
  cssGraph?: Record<string, {
    imports?: string[];
    css?: string[];
  }>;
  lazyChunks?: string[];
  dynamicPreloads?: Record<string, string[]>;
  sharedChunks?: string[];
};
/**
 * Read the client build manifest and compute runtime metadata used by
 * Cloudflare worker entry injection and Node production server startup.
 *
 * - `appBootstrapPreinitModules` — chunks the App Router browser entry imports,
 *   preinitialized during SSR.
 * - `appBootstrapPreloadModules` — those of them that would start hydration if
 *   evaluated ahead of the shell, preloaded during SSR instead.
 * - `appRouteManifestModule` — the App Router RouteManifest chunk, which the
 *   browser entry imports as it boots, preloaded during SSR.
 * - `appClientReferenceChunks` — what each App Router client reference loads
 *   in the browser, which the RSC render names in its Flight row.
 * - `lazyChunks` — chunks only reachable through dynamic `import()`, excluded
 *   from modulepreload hints.
 * - `dynamicPreloads` — per-module JS/CSS files for rendered `next/dynamic()`
 *   boundaries, injected as preload links during SSR.
 * - `cssGraph` — static chunk imports and stylesheets used to preserve Pages
 *   Router module-graph order in the initial HTML.
 * - `clientEntryFile` — the client entry chunk filename (optional, only
 *   needed for Pages Router).
 *
 * All file paths are normalised with the configured `assetBase` (basePath)
 * and `assetPrefix`.
 */
export declare function computeClientRuntimeMetadata(opts: {
  clientDir: string;
  assetBase: string;
  assetPrefix: string;
  includeClientEntry?: boolean | "pages-client-entry";
}): ClientRuntimeMetadata;
//#endregion