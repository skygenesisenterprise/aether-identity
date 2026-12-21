import { CloudflareConfig, WorkerConfig } from "cf/config";
//#region src/cache/config.d.ts
type ResponseStoreStorageOptions = {
  worker: string;
  bucket: string;
};
export declare function createWorkersResponseStoreSelfContainedConfig(options: ResponseStoreStorageOptions): Promise<{
  cache: {
    enabled: false;
  };
  exports: {
    CacheMetadata: {
      state?: "created";
      type: "durable-object";
      storage: "sqlite";
      container: undefined;
    } | {
      state?: "created";
      type: "durable-object";
      storage: "sqlite";
      container: undefined;
    };
    ResponseStoreBinding: import("cf/config").WorkerEntrypointExport;
  };
  env: {
    CACHE_BODIES: import("cf/config").R2Binding;
    CACHE_METADATA: {
      type: "durable-object";
      worker: string;
      exportName: string;
    };
    CF_VERSION_METADATA: import("cf/config").VersionMetadataBinding;
  };
}>;
export declare function createWorkersResponseStoreServiceBindingConfig(options: {
  accountId?: CloudflareConfig["accountId"];
  worker: {
    name: string;
    compatibilityDate: string;
    compatibilityFlags?: string[];
    observability?: WorkerConfig["observability"];
  };
  bucket: string;
}): Promise<{
  accountId: string | undefined;
  serviceBindingWorker: {
    cache: {
      enabled: false;
    };
    exports: {
      CacheMetadata: {
        state?: "created";
        type: "durable-object";
        storage: "sqlite";
        container: undefined;
      } | {
        state?: "created";
        type: "durable-object";
        storage: "sqlite";
        container: undefined;
      };
      ResponseStoreBinding: import("cf/config").WorkerEntrypointExport;
    };
    env: {
      CACHE_BODIES: import("cf/config").R2Binding;
      CACHE_METADATA: {
        type: "durable-object";
        worker: string;
        exportName: string;
      };
    };
    name: string;
    compatibilityDate: string;
    compatibilityFlags?: string[];
    observability?: WorkerConfig["observability"];
    entrypoint: string;
    workersDev: false;
    previewUrls: false;
  };
  applicationWorker: {
    cache: {
      enabled: false;
    };
    env: {
      RESPONSE_STORE: import("cf/config").WorkerBinding<{
        cache: {
          enabled: false;
        };
        exports: {
          CacheMetadata: {
            state?: "created";
            type: "durable-object";
            storage: "sqlite";
            container: undefined;
          } | {
            state?: "created";
            type: "durable-object";
            storage: "sqlite";
            container: undefined;
          };
          ResponseStoreBinding: import("cf/config").WorkerEntrypointExport;
        };
        env: {
          CACHE_BODIES: import("cf/config").R2Binding;
          CACHE_METADATA: {
            type: "durable-object";
            worker: string;
            exportName: string;
          };
        };
        name: string;
        compatibilityDate: string;
        compatibilityFlags?: string[];
        observability?: WorkerConfig["observability"];
        entrypoint: string;
        workersDev: false;
        previewUrls: false;
      }, "ResponseStoreService">;
      CF_VERSION_METADATA: import("cf/config").VersionMetadataBinding;
    };
  };
}>;
export declare function createWorkersCacheConfig({ versionMetadataBinding }?: {
  versionMetadataBinding?: string;
}): Promise<{
  cache: {
    enabled: false;
  };
  env: {
    [versionMetadataBinding]: import("cf/config").VersionMetadataBinding;
  };
  exports: {
    VinextCachedResponse: import("cf/config").WorkerEntrypointExport;
    VinextUncachedResponse: import("cf/config").WorkerEntrypointExport;
  };
}>;
//#endregion