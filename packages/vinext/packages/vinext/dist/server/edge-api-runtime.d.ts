//#region src/server/edge-api-runtime.d.ts
export declare function isEdgeApiRuntime(runtime: string | undefined): boolean;
export type EdgeApiExecutionRuntime = "node" | "worker";
/**
 * Remove wire-level body headers after Node's fetch implementation has decoded
 * an Edge API response. Next.js applies the same boundary in its edge sandbox.
 *
 * Workers otherwise keep the original response untouched: workerd preserves
 * the encoded body/header pair and can stream it directly to the client.
 *
 * Both runtimes drop `x-middleware-set-cookie`, the internal copy of the
 * cookies that `NextResponse.cookies` keeps for middleware. Next.js's
 * send-response never writes it to the client.
 */
export declare function finalizeEdgeApiResponse(response: Response, runtime: EdgeApiExecutionRuntime): Response;
//#endregion