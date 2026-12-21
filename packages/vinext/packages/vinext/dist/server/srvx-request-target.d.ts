//#region src/server/srvx-request-target.d.ts
/**
 * Whether srvx, serving the request on Node, got a request target that is not
 * origin-form (`GET https://other.example/x`). srvx then takes the origin of
 * `request.url` from the target, as RFC 9112 §3.2.2 asks of an origin server.
 * `vinext start` 404s every such target (see `getRepeatedSlashRedirect`) and
 * Next.js never routes one, so the request-based entries Nitro calls refuse
 * them too. The raw target is the one `nitroRequestTargetPlugin` saved before
 * h3 could rewrite `req.url`.
 */
export declare function isSrvxAbsoluteFormTarget(request: Request): boolean;
//#endregion