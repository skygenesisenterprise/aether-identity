import { ExecutionContextLike } from "../shims/request-context.js";
//#region src/server/isolate-shared-promise.d.ts
/**
 * Return a promise that follows `promise` and carries the creating request's
 * tag, so each request awaiting it resumes in its own context.
 */
export declare function tagPromiseWithRequest<T>(promise: Promise<T>): Promise<T>;
/**
 * Register `promise` with the creating request's `waitUntil()` and return a
 * promise that follows it, tagged with the creating request (see
 * `tagPromiseWithRequest`). Memoize the returned promise, not `promise`.
 *
 * @param ctx - The creating request's execution context. Defaults to the one
 *   in scope, for callers inside `runWithExecutionContext()`.
 */
export declare function shareIsolatePromise<T>(promise: Promise<T>, ctx?: Partial<Pick<ExecutionContextLike, "waitUntil">> | null): Promise<T>;
//#endregion