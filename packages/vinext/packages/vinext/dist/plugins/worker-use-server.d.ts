import { Plugin } from "vite";
//#region src/plugins/worker-use-server.d.ts
type RscPluginModule = typeof import("@vitejs/plugin-rsc");
/**
 * Replace `"use server"` modules in browser Web Worker bundles with Server
 * Function reference proxies.
 *
 * Vite bundles every worker in a fresh plugin container built from
 * `worker.plugins`, so @vitejs/plugin-rsc's `rsc:use-server` transform never
 * sees worker modules in production builds and the module bodies would be
 * emitted verbatim. Next.js compiles workers as part of the browser graph,
 * where `"use server"` exports become `createServerReference(...)` proxies.
 * This mirrors the client-environment branch of `rsc:use-server` with the
 * same reference keys, without claiming references.
 *
 * The worker realm has no router to dispatch Server Function calls. Next.js's
 * `callServer` dispatches inside `startTransition`, so the dispatch error is
 * reported globally and the call's promise never settles; the worker
 * references reproduce that instead of reaching the server.
 */
export declare function createWorkerUseServerPlugins(options: {
  rscPluginModule: Promise<RscPluginModule>;
  rscPluginPath: string;
}): Promise<Plugin[]>;
//#endregion