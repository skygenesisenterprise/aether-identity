//#region src/cache/static-assets-adapter.d.ts
export type StaticAssetsAdapterOptions = {
  /** Workers Static Assets binding name. @default "ASSETS" */
  binding?: string;
};
/**
 * Read-only page cache backed by Workers Static Assets.
 *
 * Locally prerendered Pages HTML/data and App HTML, RSC, and metadata are copied
 * into `dist/client` after the build. Runtime cache writes and invalidations are
 * intentionally no-ops; a new deployment replaces the cache contents.
 */
export declare function staticAssetsAdapter(options?: StaticAssetsAdapterOptions): {
  adapter: string;
  options: StaticAssetsAdapterOptions | undefined;
  output: {
    finalizePrerenderOutput({ root, clientOutDir }: {
      root: string;
      clientOutDir: string;
    }): void;
  };
  capabilities: {
    buildIdentity: "response-header";
    warmup: "data-cache";
  };
};
//#endregion