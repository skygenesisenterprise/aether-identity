import { CloudflareInitOptions } from "./init-platform.js";
//#region src/init-cloudflare.d.ts
export type CloudflareProjectInfo = {
  root: string;
  projectName: string;
  isAppRouter: boolean;
  hasISR: boolean;
  hasMDX: boolean;
  /** The effective Next.js config sets `output: "export"`. */
  isStaticExport?: boolean;
};
export type CloudflarePlatformSetupContext = {
  root: string;
  isAppRouter: boolean;
  existingViteConfigPath?: string;
  hasCssModules?: boolean;
  isStaticExport?: boolean;
  packageManager?: string;
  today?: string;
};
export type CloudflarePlatformSetupResult = {
  generatedViteConfig: boolean;
  skippedViteConfig: boolean;
  generatedPlatformFiles: string[];
  nextSteps: string[];
  preservedExistingGenerateScopedName: boolean;
};
export declare function validateCloudflarePlatformSetup(context: CloudflarePlatformSetupContext, cloudflare: CloudflareInitOptions): void;
export declare function setupCloudflarePlatform(context: CloudflarePlatformSetupContext, cloudflare: CloudflareInitOptions): CloudflarePlatformSetupResult;
/**
 * The existing config that keeps its own Worker name, if `--name` was given.
 * Init doesn't rename the Worker in an existing config, so callers warn instead.
 */
export declare function findConfigKeepingWorkerName(root: string, cloudflare: CloudflareInitOptions): string | undefined;
export declare function generateWranglerConfig(info: CloudflareProjectInfo, options?: CloudflareInitOptions, today?: string): string;
export declare function compactResourceName(name: string, suffix: string, maxLength: number): string;
export declare function generateResponseStoreWranglerConfig(appWranglerCode: string, root: string): string;
export declare function updateWranglerConfigForCloudflare(code: string, options: CloudflareInitOptions, context?: {
  root?: string;
  isStaticExport?: boolean;
}): string;
export declare function getWranglerImagesBinding(code: string): string;
export declare function getWranglerVersionMetadataBinding(code: string): string;
export declare function cssModulesConfigSource(indent?: string): string;
/** Generate vite.config.ts for App Router */
export declare function generateAppRouterViteConfig(info?: CloudflareProjectInfo, options?: CloudflareInitOptions, imagesBinding?: string, versionMetadataBinding?: string, serviceBinding?: boolean, assetsBinding?: string, assetsDirectory?: string, hasCssModules?: boolean): string;
/** Generate vite.config.ts for Pages Router */
export declare function generatePagesRouterViteConfig(options?: CloudflareInitOptions, imagesBinding?: string, versionMetadataBinding?: string, serviceBinding?: boolean, hasCssModules?: boolean, assetsBinding?: string, assetsDirectory?: string): string;
export declare function updateViteConfigForCssModules(filePath: string, code: string): {
  code: string;
  preservedExistingGenerateScopedName: boolean;
};
export declare function updateViteConfigForCloudflare(filePath: string, code: string, options: {
  isAppRouter: boolean;
  cache?: CloudflareInitOptions;
  assetsBinding?: string;
  assetsDirectory?: string;
  imagesBinding?: string;
  versionMetadataBinding?: string;
}): string;
export declare function usesCommonJsViteConfig(filePath: string, code: string): boolean;
//#endregion