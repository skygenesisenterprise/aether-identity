//#region src/utils/react-version.d.ts
/**
 * Lowest React accepted for App Router builds. react-server-dom-webpack 19.3.0
 * shares typed-array buffers across Flight chunks, fixed in 19.3.1.
 */
export declare const MINIMUM_REACT_VERSION: [number, number, number];
export declare function getReactUpgradeDeps(root: string, options?: {
  fromManifest?: boolean;
  installing?: boolean;
}): string[];
export declare function reactUpgradeRequiredMessage(installCommand: string, upgrades: string[], pluginRscVersion?: string): string;
export declare function isVersionBelow(version: string, minimum: [number, number, number]): boolean;
/** Walk up from a resolved module entry to find its package version. */
export declare function findPackageVersion(resolvedEntry: string, packageName: string): string | null;
//#endregion