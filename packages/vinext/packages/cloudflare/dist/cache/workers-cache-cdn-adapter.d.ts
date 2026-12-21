//#region src/cache/workers-cache-cdn-adapter.d.ts
export declare const DEFAULT_CDN_VERSION_METADATA_BINDING = "CF_VERSION_METADATA";
/** Options accepted by {@link workersCacheCdnAdapter}, forwarded to the runtime factory. */
export type CdnAdapterOptions = {
  /** Version metadata binding used to verify version-overridden requests. */
  versionMetadataBinding?: string;
};
/**
 * Cloudflare CDN cache adapter - edge-managed page-level ISR backed by the
 * Cloudflare Workers Cache.
 *
 * Unlike the data adapter (which stores cache entries in a durable store and
 * serves HIT/STALE itself), this adapter delegates serving to Workers Cache on
 * a named Worker entrypoint. The default entrypoint always runs middleware and
 * request-time routing, then renders bypass requests inline or dispatches shared
 * requests to the cached response-stage entrypoint.
 *
 * The deployment configuration enables Workers Cache only for that response-stage
 * export, so cache hits do not start the application stage. Legacy Cloudflare
 * builds receive this policy in their generated Wrangler config. Cloudflare Vite
 * plugin v2 builds declare the same entrypoint policy in `cloudflare.config.ts`.
 * Deployment readiness probes still use the uncached response entrypoint to
 * verify that named response entrypoints are available.
 *
 * The adapter adds a transport-only URL digest so distinct response-stage
 * identities cannot collide. Workers Cache owns this key independently of
 * zone Cache Rules.
 */
export declare function workersCacheCdnAdapter(options?: CdnAdapterOptions): {
  adapter: string;
  options: CdnAdapterOptions | undefined;
  output: {
    entry: string;
    matchesBuild({ plugins }: {
      plugins: readonly {
        name?: string;
      }[];
    }): boolean;
    transformHostEntry({ code, id }: {
      code: string;
      id: string;
    }): string | null;
    finalizeBuildOutput({ root, outDir, isPrimaryServerOutput }: {
      root: string;
      outDir: string;
      isPrimaryServerOutput: boolean;
    }): Promise<void>;
    type: "multi-stage";
  };
  capabilities: {
    buildIdentity: "response-header";
    isResponsePolicyHeader: (name: string) => boolean;
    requestRouting: "uncached-stage";
    responseVary: "verbatim";
    routeCacheability: "probe-manifest";
  };
};
//#endregion