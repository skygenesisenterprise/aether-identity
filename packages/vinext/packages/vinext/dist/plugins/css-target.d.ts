import { Plugin } from "vite";
//#region src/plugins/css-target.d.ts
/**
 * Applies {@link DEFAULT_CSS_TARGET} only where nobody chose a target (#4413).
 *
 * Vite merges config by concatenating arrays, and the CSS minifier keeps the
 * oldest version of each browser, so a pin merged onto a chosen target would
 * stop an app from ever raising it. Instead nothing is set while config hooks
 * run, so the app and every plugin hook see and merge plain Vite values. The
 * post-ordered `config` and `configEnvironment` hooks only note where a target
 * was set, and the pin is applied once config is resolved.
 *
 * Both the top-level `build`, which Vite's CSS plugin minifies with (a copy of
 * the environment's in per-environment builds), and every environment's `build`
 * are checked.
 */
export declare function createCssTargetPlugin(): Plugin;
//#endregion