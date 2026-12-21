import { NextIntlCatalogLoader } from "../config/next-config.js";
import { Plugin } from "vite";
//#region src/plugins/next-intl-catalog.d.ts
/**
 * Runs next-intl's catalog loader on its `experimental.messages` catalogs, as
 * Next.js does through the webpack/Turbopack rule `createNextIntlPlugin` adds.
 * With `precompile: true` the plugin also aliases use-intl's formatter to one
 * that only formats precompiled messages, so raw catalogs would render their
 * ICU placeholders literally.
 */
export declare function createNextIntlCatalogPlugin(getRoot: () => string, getCatalogLoader: () => NextIntlCatalogLoader | null): Plugin;
//#endregion