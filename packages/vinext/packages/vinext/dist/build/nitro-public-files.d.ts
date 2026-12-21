//#region src/build/nitro-public-files.d.ts
/** The Nitro options this integration reads and updates. */
export type NitroPublicFilesOptions = {
  dev?: boolean;
  preset?: string;
  baseURL?: string;
  serveStatic?: boolean | string;
  plugins?: string[];
  virtual?: Record<string, string | (() => string)>;
  output?: {
    publicDir?: string;
  };
};
/**
 * Register vinext's Nitro runtime plugin on presets whose server serves the
 * static output, so requests for public files run through vinext, including
 * its middleware, and vinext can serve the public files its router resolves.
 *
 * Nitro serves the static output from its root, so this applies only when
 * Nitro's `baseURL` is the root; vinext applies its own `basePath`. Returns
 * whether the plugin is registered.
 */
export declare function registerNitroPublicFiles(options: NitroPublicFilesOptions, pluginModule: string, getPublicFiles: () => string[]): boolean;
//#endregion