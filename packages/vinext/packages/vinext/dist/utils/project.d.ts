//#region src/utils/project.d.ts
/**
 * Shared project utilities used by `vinext init`, the vinext plugin, and
 * platform packages such as `@vinext/cloudflare`.
 *
 * These functions detect and modify project configuration without touching
 * any Next.js source files, config files, or tsconfig.json.
 */
/**
 * Ensure package.json has "type": "module".
 * Returns true if it was added (i.e. it wasn't already there).
 */
export declare function ensureESModule(root: string): boolean;
/**
 * Rename CJS config files (that use `module.exports`) to .cjs
 * to avoid breakage when "type": "module" is added.
 * Returns array of [oldName, newName] pairs that were renamed.
 */
export declare function renameCJSConfigs(root: string): Array<[string, string]>;
/** Preserve the old CLI's ESM migration for projects with a legacy Vite config. */
export declare function ensureViteConfigCompatibility(root: string): {
  renamed: Array<[string, string]>;
  addedTypeModule: boolean;
} | null;
export type PackageManagerName = "pnpm" | "yarn" | "bun" | "npm";
/**
 * Detect which package manager name is used.
 * Priority:
 * 1) lock files (walks up parent directories for monorepo support)
 * 2) package.json#packageManager
 * 3) invoking CLI user agent (npm_config_user_agent)
 * 4) npm fallback
 */
export declare function detectPackageManagerName(root: string, env?: Record<string, string | undefined>): PackageManagerName;
/**
 * Detect which package manager install command to use.
 * Returns the dev-install command string (e.g. "pnpm add -D").
 */
export declare function detectPackageManager(root: string): string;
/**
 * Walk from `start` up to the filesystem root looking for a path inside
 * node_modules. Returns the first absolute path found, or null.
 *
 * Handles monorepos where packages are hoisted to the workspace root's
 * node_modules rather than installed in each app's own node_modules.
 *
 * @param start   - Directory to begin the search (usually the project root)
 * @param subPath - Path relative to a node_modules dir, e.g. ".bin/wrangler"
 *                  or "@cloudflare/vite-plugin"
 */
export declare function findInNodeModules(start: string, subPath: string): string | null;
/**
 * Check if a vite.config file exists in the project root.
 */
export declare function hasViteConfig(root: string): boolean;
/** Return the config file Vite will load, using Vite's default precedence. */
export declare function findViteConfigPath(root: string): string | undefined;
export declare function formatMissingCloudflarePluginError(options: {
  isAppRouter: boolean;
  configFile?: string;
  /** False when configFile is not the root vite.config.* that `vinext init` updates. */
  initUpdatesConfig?: boolean;
}): string;
export type ProjectInfo = {
  root: string;
  isAppRouter: boolean;
  isPagesRouter: boolean;
  hasViteConfig: boolean;
  hasWranglerConfig: boolean;
  hasWorkerEntry: boolean;
  hasCloudflarePlugin: boolean;
  hasRscPlugin: boolean;
  hasWrangler: boolean;
  projectName: string;
  /** Pages that use `revalidate` (ISR) */
  hasISR: boolean;
  /** package.json has "type": "module" */
  hasTypeModule: boolean;
  /** .mdx files detected in app/ or pages/ */
  hasMDX: boolean;
  /** CodeHike is a dependency */
  hasCodeHike: boolean;
};
/** Check whether a wrangler config file exists in the given directory. */
export declare function hasWranglerConfig(root: string): boolean;
/**
 * Detect the project structure, routing mode, relevant config files, and
 * deploy-related dependencies. This lives in core because `vinext init`, the
 * Vite plugin, and platform packages all need the same project facts.
 */
export declare function detectProject(root: string): ProjectInfo;
type MissingDep = {
  name: string;
  version: string;
};
/**
 * Check if a package is resolvable from a given root directory using Node's
 * module resolution. Handles hoisting, pnpm symlinks, monorepos, and Yarn PnP.
 */
export declare function isPackageResolvable(root: string, packageName: string): boolean;
export declare function getMissingDeps(info: ProjectInfo,
/** Override for testing — defaults to `isPackageResolvable` */
_isResolvable?: (root: string, pkg: string) => boolean): MissingDep[];
/**
 * Return the first candidate directory (resolved against `root`) that exists,
 * or null. Used to locate conventional `app`/`pages` directories that may live
 * at the root or under `src/`.
 */
export declare function findDir(root: string, ...candidates: string[]): string | null;
/**
 * Check if the project uses App Router (has an app/ directory).
 */
export declare function hasAppDir(root: string): boolean;
//#endregion