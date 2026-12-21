import { PagesClientAssets } from "../server/pages-client-assets.js";
//#region src/build/pages-client-assets-module.d.ts
export declare const PAGES_CLIENT_ASSETS_MODULE = "vinext-client-assets.js";
export declare function buildPagesClientAssetsModule(assets: PagesClientAssets): string;
/**
 * Select the client bundle files that live outside `_next/static`, as URL
 * pathnames. Plugins emit these at the output root, for example a Module
 * Federation host's `remoteEntry.js`. Public directory files are copied
 * outside the bundle, and build metadata (vinext's and Cloudflare's
 * `.assetsignore`) is excluded.
 */
export declare function collectClientBuildFiles(fileNames: Iterable<string>): string[];
export declare function writePagesClientAssetsModuleIfMissing(outputDir: string, moduleSource: string): void;
//#endregion