import { Plugin } from "vite";
//#region src/plugins/client-compile-hints.d.ts
/**
 * V8's file-level explicit compile hint (Chrome 136+). V8 compiles every
 * function in a file that starts with this comment eagerly, on the background
 * thread that streams the script, instead of lazily on the main thread the
 * first time each function runs. Other engines ignore it.
 * https://v8.dev/blog/explicit-compile-hints
 */
export declare const CLIENT_COMPILE_HINT = "//# allFunctionsCalledOnLoad";
/**
 * Marks the client chunks every page load runs with V8's compile hint.
 *
 * Those are the browser entry chunks and the chunks they import statically:
 * React, React DOM, the Flight client and the vinext runtime. Hydration calls
 * most of their functions on load, so lazy compilation only moves that work
 * onto the main thread. Chunks reached through dynamic imports (route code,
 * lazy client references, navigation-only modules) keep lazy compilation,
 * since eagerly compiling code a page may never call costs time and memory.
 *
 * The hint has to be the first line of the file, so it is added in the last
 * generateBundle pass, after minification and after Vite's import analysis
 * prepends its `__vite__mapDeps` preload helper. That pass runs after Rolldown
 * hashes file names, so `augmentChunkHash` salts the hash of every chunk that
 * gets the hint: a hinted file never reuses the URL of an unhinted one, which
 * browsers may hold as immutable. Its sourcemap keeps following the chunk's
 * name, so builds that name sourcemaps themselves are left alone.
 */
export declare function createClientCompileHintsPlugin(isBrowserEntry: (id: string) => boolean): Plugin;
//#endregion