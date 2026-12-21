//#region src/previews-deploy.d.ts
/** CLI options for `vinext-cloudflare previews deploy`. */
export declare function parsePreviewsDeployArgs(args: string[]): {
  help: boolean;
  name: string | undefined;
  mode: string | undefined;
  skipBuild: boolean;
  viteConfig: string | undefined;
};
//#endregion