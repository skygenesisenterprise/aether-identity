//#region src/server/server-action-not-found.d.ts
export declare function getServerActionNotFoundMessage(actionId: string | null): string;
export declare function isServerActionNotFoundError(error: unknown, actionId: string | null): boolean;
export declare function createServerActionNotFoundResponse(): Response;
/**
 * Log the unknown action id, clear the request context, and build the 404.
 * Shared by action forwarding, action execution, and the RSC handler.
 */
export declare function respondServerActionNotFound(actionId: string | null, clearRequestContext: () => void): Response;
/**
 * Throw an `UnrecognizedActionError` when the server reported the requested
 * server action id as unknown (the `x-nextjs-action-not-found` response
 * header); otherwise return so the caller can keep processing the response.
 *
 * The client-side counterpart of `createServerActionNotFoundResponse`. The
 * typed error lets client `catch` blocks call the public
 * `unstable_isUnrecognizedActionError` predicate to detect client/server
 * deployment skew and recover (typically by reloading the page).
 *
 * Mirrors Next.js, whose server-action reducer throws `UnrecognizedActionError`
 * on this same response header:
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/client/components/router-reducer/reducers/server-action-reducer.ts
 */
export declare function throwOnServerActionNotFound(response: Pick<Response, "headers">, actionId: string): void;
//#endregion