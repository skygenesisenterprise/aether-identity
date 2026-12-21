import MagicString from "magic-string";
//#region src/build/output-root-externals.d.ts
/**
 * Rewrite external virtual ids into imports of files that live at a fixed
 * place relative to the output root.
 *
 * Some server modules (the cacheability manifest, the pregenerated concrete
 * paths, the Pages client assets) are written beside the server entry, and
 * deploy steps can rewrite them after the build. Rolldown leaves a relative
 * external specifier exactly as written, but it can move the importing module
 * into any chunk, for example a shared chunk under `_next/static/` when the
 * entry becomes a facade. Keeping the virtual id external and resolving it
 * against each chunk's own location keeps the import pointing at the file.
 *
 * `targets` maps each external id to its file path relative to the output root.
 */
export declare function rewriteOutputRootExternals(code: string, chunkFileName: string, targets: ReadonlyMap<string, string>): {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
} | null;
//#endregion