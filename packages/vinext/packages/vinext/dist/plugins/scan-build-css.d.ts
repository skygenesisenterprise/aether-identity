import { Plugin } from "vite";
//#region src/plugins/scan-build-css.d.ts
/**
 * @vitejs/plugin-rsc discovers client and server references with two
 * write-less scan builds whose output is discarded, and its `rsc:scan-strip`
 * plugin reduces every module to its import specifiers. A stylesheet cannot
 * contribute a JavaScript import, yet without this plugin every stylesheet in
 * the app still ran through PostCSS/Tailwind/Sass in both scans. Empty their
 * source during those scans only; real builds and dev are unchanged.
 */
export declare function createScanBuildCssPlugin(): Plugin;
//#endregion