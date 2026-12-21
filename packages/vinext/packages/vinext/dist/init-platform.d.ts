import { Readable, Writable } from "node:stream";
//#region src/init-platform.d.ts
export type InitPlatform = "cloudflare" | "node";
export type InitDataCache = "kv" | "none";
export type InitCdnCache = "data-cache" | "none" | "response-store" | "static-assets" | "workers-cache";
export type InitImageOptimization = "cloudflare-images" | "none";
export type InitResponseStoreMode = "self-contained" | "service-binding";
export type CloudflareInitOptions = {
  dataCache: InitDataCache;
  cdnCache: InitCdnCache;
  imageOptimization: InitImageOptimization;
  responseStoreMode?: InitResponseStoreMode;
  warmCdnCache?: boolean;
  legacyWrangler?: boolean;
  /** Proceed even though the root Wrangler config belongs to another Worker. */
  ignoreWranglerConfig?: boolean;
  prerender?: boolean;
  /** Worker name for generated config, instead of one derived from package.json. */
  name?: string;
};
export declare const INIT_PLATFORMS: {
  cloudflare: {
    name: string;
    options: typeof resolveCloudflareInitOptions;
  };
  node: {
    name: string;
    options: () => Promise<undefined>;
  };
};
export type PlatformPromptOptions = {
  env?: Record<string, string | undefined>;
  input?: Readable;
  output?: Writable;
  isInteractive?: boolean;
  question?: (prompt: string) => Promise<string>;
};
export type ResolvedInitOptions = {
  platform: InitPlatform;
  cloudflare?: CloudflareInitOptions;
  prerender: boolean;
};
export declare function isAgentEnvironment(env?: Record<string, string | undefined>): boolean;
export declare function parsePlatformArg(args: string[]): InitPlatform | undefined;
export declare function parseNameArg(args: string[]): string | undefined;
export declare function validateWorkerName(value: string): void;
export declare function parseDataCacheArg(args: string[]): InitDataCache | undefined;
export declare function parseCdnCacheArg(args: string[]): InitCdnCache | undefined;
export declare function parseImageOptimizationArg(args: string[]): InitImageOptimization | undefined;
export declare function parseResponseStoreModeArg(args: string[]): InitResponseStoreMode | undefined;
export declare function parsePrerenderArg(args: string[]): boolean | undefined;
export declare function parseWarmCdnCacheArg(args: string[]): boolean | undefined;
export declare function resolveInitPlatform(args: string[], options?: PlatformPromptOptions): Promise<InitPlatform>;
export declare function resolveInitOptions(args: string[], options?: PlatformPromptOptions): Promise<ResolvedInitOptions>;
export declare function resolveInitPrerender(args: string[], options?: PlatformPromptOptions, platform?: InitPlatform): Promise<boolean>;
export declare function resolveInitWarmCdnCache(args: string[], options?: PlatformPromptOptions): Promise<boolean>;
export declare function resolveCloudflareInitOptions(args: string[], options?: PlatformPromptOptions): Promise<CloudflareInitOptions>;
//#endregion