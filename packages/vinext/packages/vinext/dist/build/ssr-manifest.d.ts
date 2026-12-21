//#region src/build/ssr-manifest.d.ts
export type BundleBackfillChunk = {
  type: "chunk";
  fileName: string;
  name?: string;
  isEntry?: boolean;
  facadeModuleId?: string | null;
  imports?: string[];
  modules?: Record<string, unknown>;
  viteMetadata?: {
    importedCss?: Set<string>;
    importedAssets?: Set<string>;
  };
};
/**
 * Realpath with NATIVE separators (backslashes on Windows). Callers apply
 * `toSlash` where the result becomes a module id / manifest key.
 */
export declare function tryRealpathSync(candidate: string): string | null;
/** Forward-slash `path.relative(root, moduleId)`, which may escape with `../`. */
export declare function relativeToRoot(root: string, moduleId: string): string;
export declare function relativeWithinRoot(root: string, moduleId: string): string | null;
export declare function augmentSsrManifestFromBundle(ssrManifest: Record<string, string[]>, bundle: Record<string, BundleBackfillChunk | {
  type: string;
}>, root: string, base?: string): Record<string, string[]>;
//#endregion