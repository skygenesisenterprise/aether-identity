import { Plugin } from "vite";
//#region src/plugins/use-cache-callable.d.ts
type RscTransforms = typeof import("@vitejs/plugin-rsc/transforms");
type Options = {
  projectRoot: string;
  cacheRuntime: string;
  allowMissingRsc?: boolean;
  /**
   * The Server Actions encryption key vinext loaded for an auto-registered
   * @vitejs/plugin-rsc, so reference names derive from the same key.
   */
  getEncryptionKey?: () => string | undefined;
};
type BrowserTransformOptions = {
  environmentName: string;
  reference: {
    referenceKey: string;
  };
  secureExportName: (name: string) => string;
  createReference: (referenceId: string, name: string) => string;
};
type BrowserTransformOutput = NonNullable<ReturnType<RscTransforms["transformDirectiveProxyExport"]>>;
export type UseCacheCallableApi = {
  /**
   * Compile a browser Web Worker module like the client environment does,
   * with the same reference ids, without claiming references.
   */
  transformWorkerModule(code: string, id: string, createReference: BrowserTransformOptions["createReference"]): Promise<BrowserTransformOutput["output"] | undefined>;
};
declare const PLUGIN_NAME = "vinext:server-function-directives";
export declare function createUseCacheCallablePlugin(options: Options): Promise<[Plugin<UseCacheCallableApi>, Plugin]>;
//#endregion
export { PLUGIN_NAME as USE_CACHE_PLUGIN_NAME };