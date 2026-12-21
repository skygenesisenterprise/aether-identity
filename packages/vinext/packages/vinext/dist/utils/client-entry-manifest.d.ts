import { ClientReferenceChunks } from "./client-reference-chunks.js";
//#region src/utils/client-entry-manifest.d.ts
export declare const VINEXT_CLIENT_ENTRY_MANIFEST = "vinext-client-entry-manifest.json";
/**
 * Build manifest keys of App Router client reference modules -> the chunk of
 * the module that registers the reference (see build/client-reference-chunks.ts).
 * It names source files, so it sits under `.vite/` with Vite's build manifest,
 * which deploys leave out of the public assets.
 */
export declare const VINEXT_CLIENT_REFERENCE_SOURCES = ".vite/vinext-client-reference-sources.json";
export type ClientEntryManifest = {
  pagesClientEntry?: string;
  appBrowserEntry?: string;
  /**
   * The chunk holding the App Router browser runtime, whose evaluation starts
   * hydration. A user chunk group can move it out of `appBrowserEntry`.
   */
  appBrowserRuntime?: string;
  /** The App Router RouteManifest chunk, which the browser entry imports as it boots. */
  appRouteManifest?: string;
  /** What each App Router client reference loads in the browser. */
  appClientReferenceChunks?: ClientReferenceChunks;
};
export declare function readClientEntryManifest(clientDir: string): ClientEntryManifest | undefined;
export declare function readClientReferenceSources(clientDir: string): Record<string, string> | undefined;
export declare function findClientEntryFileFromVinextManifest(manifest: ClientEntryManifest | undefined, assetBase: string): string | undefined;
export declare function findPagesClientEntryFileFromVinextManifest(manifest: ClientEntryManifest | undefined, assetBase: string): string | undefined;
//#endregion