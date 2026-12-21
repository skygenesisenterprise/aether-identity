import "../utils/protocol-headers.js";
import "./headers.js";
import { restoreStaticFileSignalFromTransport } from "./static-file-signal.js";
import { attachRequestCfMetadata } from "./request-pipeline.js";
import { isDraftModeRequest } from "../shims/headers.js";
import { getScriptNonceFromHeaderSources } from "./csp.js";
import { restoreImageOptimizationSignalFromTransport } from "./image-optimization.js";
import { isRouteTreePrefetchRequest } from "./app-route-tree-prefetch.js";
import "./app-worker-stages.js";
//#region src/server/app-request-stage-dispatch.ts
/**
* Whether this request needs the complete App response graph before ordinary
* request-stage routing can safely classify it.
*/
function appRequestUsesFullResponseGraph(request, options) {
	if (request.method !== "GET" && request.method !== "HEAD") return true;
	if (request.headers.get("upgrade")?.split(",").some((value) => value.trim().toLowerCase() === "websocket")) return true;
	if (process.env.VINEXT_PRERENDER === "1") return true;
	if (options.trustedPrerenderState) return true;
	if (isDraftModeRequest(request, options.draftModeSecret)) return true;
	if (request.headers.has("x-vinext-prerender-route-params")) return true;
	if (getScriptNonceFromHeaderSources(request.headers) !== void 0 || isRouteTreePrefetchRequest(request)) return true;
	const url = new URL(request.url);
	return (options.basePath && url.pathname.startsWith(options.basePath + "/") ? url.pathname.slice(options.basePath.length) : url.pathname).startsWith("/__vinext/");
}
/**
* Select the request-only or complete App graph and perform the transport
* bookkeeping needed by a full-stage dispatch.
*/
async function dispatchAppRequestStage(request, ctx, dispatchResponseStage, options) {
	if (!dispatchResponseStage) throw new Error("App request stage requires a response-stage dispatcher");
	if (appRequestUsesFullResponseGraph(request, options)) {
		const staticFileSignalToken = crypto.randomUUID();
		const headRequest = request.method === "HEAD";
		const response = await dispatchResponseStage(headRequest ? attachRequestCfMetadata(new Request(request, { method: "GET" }), request) : request, {
			kind: "app-full-request",
			buildId: options.buildId,
			cacheability: {
				policyHeaders: null,
				probeMode: options.probeMode,
				resolvedRoutePathname: new URL(request.url).pathname
			},
			draftModeCookie: null,
			headRequest,
			middlewareCookieOverlay: null,
			prerenderDiscovery: options.prerenderDiscovery,
			protocolVersion: 13,
			requestOrigin: new URL(request.url).origin,
			scriptNonce: null,
			staticFileSignalToken,
			trustedPrerenderState: options.trustedPrerenderState ?? null
		}, { cache: "bypass" });
		return await restoreImageOptimizationSignalFromTransport(await restoreStaticFileSignalFromTransport(response, staticFileSignalToken), staticFileSignalToken);
	}
	return options.handleRequest(request, ctx, false, dispatchResponseStage, options.probeMode);
}
//#endregion
export { appRequestUsesFullResponseGraph, dispatchAppRequestStage };
