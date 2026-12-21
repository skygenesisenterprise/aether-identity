import { ClientReferenceChunks } from "../utils/client-reference-chunks.js";
import { ResolvedConfig, Rollup } from "vite";
//#region src/build/client-reference-chunks.d.ts
/**
 * Collect what each App Router client reference loads in the browser from the
 * client bundle: the chunk holding the module that registers it (see
 * plugins/rsc-client-reference-loaders.ts), and the JS chunks and stylesheets
 * that chunk needs, as Vite's preload helper would load them for a dynamic
 * import. JS chunks the App browser entry imports statically have loaded
 * before any Flight row decodes, so they are left out.
 *
 * @param moduleKeys Client reference modules by resolved id, with the keys of
 *   the references each registers.
 * @param modulePreload The client build's `build.modulePreload`, which picks
 *   the JS chunks to modulepreload, as it does for Vite's preload helper. Its
 *   `resolveDependencies` sees the chunk that dynamically imports each
 *   registering module as the host, as Vite passes it.
 */
export declare function collectClientReferenceChunks(bundle: Rollup.OutputBundle, moduleKeys: ReadonlyMap<string, readonly string[]>, appBrowserEntry: Rollup.OutputChunk | undefined, modulePreload?: ResolvedConfig["build"]["modulePreload"]): ClientReferenceChunks | undefined;
/**
 * Vite's build manifest keys a dynamic import by the module it imports, and
 * next/dynamic's SSR preloads look up the module a boundary imports (see
 * shims/dynamic-preload-chunks.tsx). The client build imports a client
 * reference outside every group through the module that registers it, not
 * the reference's own module, so map the reference's module to the chunk of
 * the module that registers it, keyed as Vite keys a manifest entry.
 *
 * @param getImportedIds A module's static imports, as the bundler resolved
 *   them.
 */
export declare function collectClientReferenceSources(bundle: Rollup.OutputBundle, getImportedIds: (moduleId: string) => readonly string[] | undefined, root: string): Record<string, string> | undefined;
//#endregion