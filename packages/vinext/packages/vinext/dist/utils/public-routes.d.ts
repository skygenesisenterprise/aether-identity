//#region src/utils/public-routes.d.ts
export declare function scanPublicFileRoutes(root: string, configuredPublicDir?: string | false): string[];
/** List the files in the public directory as `/`-prefixed relative paths. */
export declare function scanPublicFiles(root: string, configuredPublicDir?: string | false): string[];
//#endregion