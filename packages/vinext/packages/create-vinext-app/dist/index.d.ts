//#region src/index.d.ts
type PackageManagerName = "npm" | "pnpm" | "yarn" | "bun";
type InitPlatform = "cloudflare" | "node";
type InitDataCache = "kv" | "none";
type InitCdnCache = "data-cache" | "none" | "response-store" | "static-assets" | "workers-cache";
type InitImageOptimization = "cloudflare-images" | "none";
type InitResponseStoreMode = "self-contained" | "service-binding";
type CloudflareInitOptions = {
  dataCache: InitDataCache;
  cdnCache: InitCdnCache;
  imageOptimization: InitImageOptimization;
  responseStoreMode?: InitResponseStoreMode;
  warmCdnCache?: boolean;
  legacyWrangler?: boolean;
  /** Worker name for generated config, instead of one derived from package.json. */
  name?: string;
};
type ResolvedInitOptions = {
  platform: InitPlatform;
  cloudflare?: CloudflareInitOptions;
  prerender: boolean;
};
type CreateVinextAppOptions = {
  appPath: string;
  packageManager: PackageManagerName;
  install?: boolean;
  git?: boolean;
  yes?: boolean;
  initOptions: ResolvedInitOptions;
  _exec?: (cmd: string, opts: {
    cwd: string;
    stdio: string;
  }) => string | void | Promise<string | void>;
};
export declare function createVinextApp(options: CreateVinextAppOptions): Promise<void>;
export declare function runCreateVinextAppCli(args: string[]): Promise<void>;
//#endregion