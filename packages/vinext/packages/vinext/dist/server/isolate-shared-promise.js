import { getRequestExecutionContext } from "../shims/request-context.js";
//#region src/server/isolate-shared-promise.ts
/**
* Make a promise memoized for the isolate safe for every request to await.
*
* Two workerd behaviors make a promise shared across requests unsafe as is:
*
* - workerd binds the I/O a promise waits on (timers, fetches, dynamic
*   `import()` under the legacy module registry) to the request that started
*   it. If that request is canceled first, for example because the client
*   navigated away or aborted a prefetch, the continuations are dropped and the
*   promise never settles. Every later request that awaits it would wait
*   forever. `waitUntil()` keeps the creating request's context running after
*   cancellation, so the work finishes for everyone.
* - workerd tags each promise with the request that creates it, and resumes
*   each request awaiting a tagged promise in that request's own context. V8's
*   optimizing compilers (Maglev and TurboFan) allocate promises without the
*   tag (https://github.com/cloudflare/workerd/issues/8228), so a promise
*   created by optimized code resumes every waiter in the request that settles
*   it. workerd then rejects the waiters' I/O, tracing spans and `console`
*   calls there with "Cannot perform I/O on behalf of a different request".
*   `Promise.withResolvers()` is a builtin those compilers call rather than
*   inline, so its promise is always tagged.
*
* Call these only where the shared promise is created. Later requests that
* merely await the returned promise need nothing.
*/
function ignore() {}
/**
* Return a promise that follows `promise` and carries the creating request's
* tag, so each request awaiting it resumes in its own context.
*/
function tagPromiseWithRequest(promise) {
	const PromiseConstructor = Promise;
	if (typeof PromiseConstructor.withResolvers !== "function") return promise;
	const tagged = PromiseConstructor.withResolvers();
	promise.then(tagged.resolve, tagged.reject);
	return tagged.promise;
}
/**
* Register `promise` with the creating request's `waitUntil()` and return a
* promise that follows it, tagged with the creating request (see
* `tagPromiseWithRequest`). Memoize the returned promise, not `promise`.
*
* @param ctx - The creating request's execution context. Defaults to the one
*   in scope, for callers inside `runWithExecutionContext()`.
*/
function shareIsolatePromise(promise, ctx) {
	(typeof ctx?.waitUntil === "function" ? ctx : getRequestExecutionContext())?.waitUntil?.(promise.then(ignore, ignore));
	return tagPromiseWithRequest(promise);
}
const SHARE_ISOLATE_PROMISE_KEY = Symbol.for("vinext.shareIsolatePromise");
globalThis[SHARE_ISOLATE_PROMISE_KEY] ??= shareIsolatePromise;
//#endregion
export { shareIsolatePromise, tagPromiseWithRequest };
