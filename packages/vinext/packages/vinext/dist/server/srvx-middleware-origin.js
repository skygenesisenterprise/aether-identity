import { resolveRequestProtocol, resolveTrustedForwardedHost } from "./proxy-trust.js";
//#region src/server/srvx-middleware-origin.ts
/**
* The server-owned origin middleware runs against when srvx serves the
* request on Node. srvx builds `request.url` from the client's Host and
* `X-Forwarded-Proto` headers, which must not decide whether a rewrite to
* another host is external, so like the Node production server (and Next.js,
* which uses its hostname and port) this uses the socket's TLS state and
* local port, or a trusted `X-Forwarded-Proto` and `X-Forwarded-Host`.
* Undefined on other hosts, and on Vercel, which routes by hostname like
* Workers; they keep the request URL's origin.
*/
function resolveSrvxMiddlewareOrigin(request) {
	const socket = request.runtime?.node?.req?.socket;
	if (!socket || process.env.VERCEL) return void 0;
	return `${socket.encrypted === true || resolveRequestProtocol(request.headers) === "https" ? "https:" : "http:"}//${resolveTrustedForwardedHost(request.headers) ?? (socket.localPort === void 0 ? "localhost" : `localhost:${socket.localPort}`)}`;
}
//#endregion
export { resolveSrvxMiddlewareOrigin };
