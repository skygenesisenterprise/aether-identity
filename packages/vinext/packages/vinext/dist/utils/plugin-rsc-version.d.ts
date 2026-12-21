//#region src/utils/plugin-rsc-version.d.ts
/** Return the installed @vitejs/plugin-rsc version, or throw if it is unsupported. */
export declare function assertPluginRscVersion(resolvedRscPath: string): string;
/** Whether the package owning `dir` must install its own react-server-dom-webpack. */
export declare function needsAppReactServerDom(dir: string, pluginRscVersion: string): boolean;
//#endregion