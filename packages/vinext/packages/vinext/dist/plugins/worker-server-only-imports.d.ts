import { Plugin } from "vite";
//#region src/plugins/worker-server-only-imports.d.ts
export declare const SERVER_ONLY_SPECIFIER_RE: RegExp;
/**
 * Reject `server-only` imports inside browser Web Worker bundles.
 *
 * Vite bundles every worker in a fresh plugin container built from
 * `worker.plugins`, so neither `vinext:validate-server-only-client-imports`
 * nor @vitejs/plugin-rsc's `rsc:validate-imports` sees worker modules in
 * production builds. Next.js compiles workers as part of the browser graph
 * and fails the build for these imports with both webpack and Turbopack.
 *
 * Like `rsc:validate-imports`, this guards resolution rather than scanning
 * source, so every specifier form (static, dynamic, re-export, require) is
 * caught before vinext's no-op `server-only` alias applies. `"use server"`
 * modules need no exemption: `vinext:worker-use-server` replaces them with
 * Server Function references, so their imports are never resolved.
 */
export declare function createWorkerServerOnlyImportsPlugin(): Plugin;
//#endregion