//#region src/utils/plugin-react-version.d.ts
/**
 * Resolve @vitejs/plugin-react from the project, falling back to vinext's own
 * install when the project has none or reaches an unsupported version.
 * Returns null when it is not installed, and throws when every copy found is
 * unsupported.
 */
export declare function resolvePluginReactPath(projectRoot: string, fallbackFrom?: string): string | null;
/**
 * The @vitejs/plugin-react upgrade vinext init must install before vinext.
 * A declared copy below the floor conflicts with vinext's peer range: npm stops
 * with ERESOLVE, and pnpm installs but vinext refuses to start.
 */
export declare function getPluginReactUpgradeDeps(root: string): string[];
//#endregion