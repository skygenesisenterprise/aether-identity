//#region src/server/nitro-public-files-plugin.d.ts
/**
 * Nitro runtime plugin that lets vinext serve the files in `public/`.
 *
 * Nitro's static handler answers a request for a public file before any app
 * handler runs, so middleware would never see it. The plugin sends those
 * requests to vinext instead. vinext's router then decides which public file
 * a request resolves to, for example the destination of a rewrite, but only
 * the static handler can read the file from the server output. The plugin
 * publishes an asset fetcher that sends a request back through the Nitro app,
 * where the static handler answers it.
 *
 * This module runs in Nitro's server bundle, separate from vinext's request
 * handlers, so it imports nothing and shares state through `globalThis`.
 */
export declare const NITRO_ASSETS_KEY = "vinext.nitro.assets";
type NitroApp = {
  fetch: (request: Request) => Response | Promise<Response>;
  captureError?: (error: unknown, context: {
    tags?: string[];
  }) => void;
};
export type NitroAssets = {
  fetch(request: Request): Promise<Response>;
  /** Whether a request is an asset fetch that Nitro's static handler did not answer. */
  isAssetRequest(request: Request): boolean;
};
type NitroPublicFilesPluginOptions = {
  /**
   * The static files Nitro serves for the files in `public/`, including
   * their compressed copies, keyed as Nitro's static handler keys them.
   */
  publicAssets: string[];
  /** Sends a request to vinext's request handler. */
  fetchApp(request: Request): Promise<Response>;
};
export declare function createNitroPublicFilesPlugin(options: NitroPublicFilesPluginOptions): (nitroApp: NitroApp) => void;
//#endregion