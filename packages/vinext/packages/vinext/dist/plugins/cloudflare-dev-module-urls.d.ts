import { Plugin } from "vite";
//#region src/plugins/cloudflare-dev-module-urls.d.ts
/**
 * Vite's internal middlewares that serve module requests (`/@vite/client`,
 * `/@id/*`, JS and CSS source files) and `/@fs/*` paths, preceded by the one
 * that strips a non-root `base` from the URL and the one that answers the HMR
 * client's reconnect ping (`Accept: text/x-vite-ping`) with a 204 instead of
 * the Worker rendering a page for it. If Vite renames them, none are found and
 * every request falls through, which is the behavior without this plugin.
 *
 * `viteServePublicMiddleware` is deliberately excluded so that `public/` files
 * reach the Worker and middleware, as they do in production. Without it, the
 * transform middleware reports a public `.js` or `.css` file as an
 * `ERR_LOAD_PUBLIC_URL` error, which is treated as a fall-through.
 */
export declare const VITE_MODULE_MIDDLEWARE_NAMES: Set<string>;
/**
 * Vite's internal middleware that serves files under the project root. Vite
 * gives imported assets root-relative URLs (`import logo from "./logo.svg"`
 * and CSS `url(./bg.png)` both resolve to paths like `/app/logo.svg`), and only
 * this middleware serves them. It also serves every other project file, and a
 * Worker route can share its path with one (e.g. an `api/` directory and an
 * `/api/*` route handler), so it only runs for referenced assets. See
 * `isReferencedAsset`. Navigations to a referenced asset
 * are served too: in production its URL is under `/_next/static/`, which never
 * reaches the Worker.
 */
export declare const VITE_STATIC_MIDDLEWARE_NAME = "viteServeStaticMiddleware";
type CloudflareDevModuleUrlsOptions = {
  /** Whether the Cloudflare Vite plugin is present. Read when the dev server starts. */
  isEnabled: () => boolean;
};
/**
 * Creates the plugin that lets Vite serve its module URLs before the Cloudflare
 * plugin's `runWorkerFirst` routing in dev.
 *
 * @param options - Plugin options
 * @returns The Vite plugin
 */
export declare function createCloudflareDevModuleUrlsPlugin(options: CloudflareDevModuleUrlsOptions): Plugin;
//#endregion