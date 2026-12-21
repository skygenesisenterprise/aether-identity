import { ResponseStoreLocationHint } from "@cloudflare/workers-response-store";
//#region src/cache/response-store-adapter.d.ts
export type ResponseStoreAdapterOptions = {
  /**
   * Best-effort location for metadata Durable Objects on first creation.
   * Changing this does not move existing objects and should be treated as a
   * cache-cold deployment change.
   */
  locationHint?: ResponseStoreLocationHint;
  mode?: "self-contained" | "service-binding";
  /** Split version-scoped metadata across this many Durable Objects. */
  shards?: number;
};
/**
 * Use Workers Response Store for both vinext response-stage and data caching.
 * Service-binding mode keeps storage in a separate cache Worker. Self-contained
 * mode keeps the same API and loopback in the application Worker.
 */
export declare function responseStoreAdapter(options?: ResponseStoreAdapterOptions): {
  cdn: {
    options?: undefined;
    adapter: string;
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
      type: "multi-stage";
    };
    capabilities: {
      buildIdentity: "response-header";
      isResponsePolicyHeader: (name: string) => boolean;
      requestRouting: "uncached-stage";
      warmup: "response-store";
    };
  } | {
    options: Pick<ResponseStoreAdapterOptions, "locationHint" | "shards">;
    adapter: string;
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
      type: "multi-stage";
    };
    capabilities: {
      buildIdentity: "response-header";
      isResponsePolicyHeader: (name: string) => boolean;
      requestRouting: "uncached-stage";
      warmup: "response-store";
    };
  };
  data: {
    options?: undefined;
    adapter: string;
  } | {
    options: Pick<ResponseStoreAdapterOptions, "locationHint" | "shards">;
    adapter: string;
  };
};
//#endregion