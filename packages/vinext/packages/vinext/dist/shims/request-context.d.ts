//#region src/shims/request-context.d.ts
/**
 * Request ExecutionContext — AsyncLocalStorage-backed accessor.
 *
 * Makes the Cloudflare Workers `ExecutionContext` (which provides
 * `waitUntil`) available to any code on the call stack during a request
 * without requiring it to be threaded through every function signature.
 *
 * Usage:
 *
 *   // In the worker entry, wrap the handler:
 *   import { runWithExecutionContext } from "vinext/shims/request-context";
 *   export default {
 *     fetch(request, env, ctx) {
 *       return runWithExecutionContext(ctx, () => handler.fetch(request, env, ctx));
 *     }
 *   };
 *
 *   // Anywhere downstream:
 *   import { getRequestExecutionContext } from "vinext/shims/request-context";
 *   const ctx = getRequestExecutionContext(); // null on Node.js dev
 *   ctx?.waitUntil(somePromise);
 */
/**
 * Minimal structural ExecutionContext interface, kept free of any host-runtime
 * dependency.
 */
export type ExecutionContextLike = {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
  /** Host runtime executing the current request. */
  hostRuntime?: "node" | "worker";
  /**
   * Set by the Node production server. A Pages API handler that outlives its
   * response is not registered with waitUntil, so, as in `next start`, a
   * graceful shutdown does not wait for it.
   */
  skipsPagesApiHandlerWaitUntil?: boolean;
  /**
   * Optional host-provided cache handle that some runtimes expose on the
   * execution context. Typed as `unknown` to keep this module runtime-agnostic;
   * CDN cache adapters that know the concrete shape narrow it themselves.
   */
  cache?: unknown;
  /** Server-owned origin for credential-bearing Pages revalidation loopbacks. */
  trustedRevalidateOrigin?: string;
  /**
   * Node production server signal that aborts when the client disconnects
   * before the response finishes. Its Request only follows this signal, so the
   * App RSC handler takes it from here (UnifiedRequestContext.requestSignal).
   */
  requestSignal?: AbortSignal;
  /**
   * Server-owned origin middleware runs against. Set by the Node production
   * server and by entries that srvx serves on Node (Nitro's Node presets,
   * @vitejs/plugin-rsc's dev and preview handlers), whose request URL comes
   * from the client's Host header. Without it
   * middleware uses the request URL's origin, which Workers can trust because
   * the platform routes by hostname.
   */
  middlewareOrigin?: string;
  /** Worker-owned in-process dispatcher for authenticated Pages revalidation. */
  dispatchPagesRevalidate?: (request: Request) => Promise<Response>;
  /** Marks a request currently executing through the internal revalidation dispatcher. */
  isInternalPagesRevalidation?: boolean;
  /** Marks a build-secret-authorized Worker request that may run prerender discovery hooks. */
  isPrerenderPathDiscovery?: boolean;
  /** Marks an adapter-invoked regeneration of an entry stored for this build. */
  isStoredEntryRegeneration?: boolean;
  /**
   * Installed only by the prerender server: records the page's special error
   * that escaped the shell, with the headers to store, for the build.
   */
  recordPrerenderSpecialError?: (marker: PrerenderSpecialErrorMarker) => void;
};
export type PrerenderSpecialErrorMarker = {
  headers: Record<string, string>;
  status: number;
};
/**
 * Run `fn` with the given `ExecutionContext` available via
 * `getRequestExecutionContext()` for the duration of the call (including
 * all async continuations, such as RSC streaming).
 *
 * Call this at the top of your Worker's `fetch` handler, wrapping the
 * delegation to vinext so the context propagates through the entire
 * request pipeline.
 */
export declare function runWithExecutionContext<T>(ctx: ExecutionContextLike, fn: () => Promise<T>): Promise<T>;
export declare function runWithExecutionContext<T>(ctx: ExecutionContextLike, fn: () => T | Promise<T>): T | Promise<T>;
/**
 * Get the `ExecutionContext` for the current request, or `null` when called
 * outside a `runWithExecutionContext()` scope (e.g. on Node.js dev server).
 *
 * Use `ctx?.waitUntil(promise)` to schedule background work that must
 * complete before the Worker isolate is torn down.
 */
export declare function getRequestExecutionContext(): ExecutionContextLike | null;
//#endregion