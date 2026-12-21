import { VinextAssetFetcher } from "./multi-stage.js";
//#region src/server/nitro-public-files.d.ts
type NitroFetchEntry = {
  fetch(request: Request): Promise<Response>;
};
/**
 * Wrap the App Router SSR service that Nitro dispatches requests to, so a
 * public file the router resolves is served by Nitro's static handler.
 */
export declare function withNitroPublicFiles(entry: NitroFetchEntry): NitroFetchEntry;
type PagesWorkerEntry<Env, Context extends object> = {
  fetch(request: Request, env: Env, ctx: Context & {
    assets?: VinextAssetFetcher;
  }): unknown;
};
/**
 * Give the Pages Router worker that Nitro dispatches requests to an asset
 * fetcher that reads files through Nitro's static handler.
 */
export declare function withNitroPagesPublicFiles<Env, Context extends object>(worker: PagesWorkerEntry<Env, Context>): PagesWorkerEntry<Env, Context>;
//#endregion