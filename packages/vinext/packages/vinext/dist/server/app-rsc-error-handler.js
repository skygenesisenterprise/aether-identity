import "../utils/protocol-headers.js";
import "./app-rsc-vary.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { createRscOnErrorHandler } from "./app-rsc-errors.js";
//#region src/server/app-rsc-error-handler.ts
const loggedErrorsByRequest = /* @__PURE__ */ new WeakMap();
/**
* Build a per-request RSC error handler that extracts request metadata from
* the incoming Web `Request`, wires it into a `createRscOnErrorHandler` call,
* and binds the configured `reportRequestError` reporter.
*
* Takes all deps explicitly. The only module-level state is the set of errors
* each request already logged, keyed weakly by its `Request`.
*/
function createAppRscOnErrorHandler(reportRequestError, request, pathname, routePath, overrides) {
	const requestHeaders = Object.fromEntries(request.headers.entries());
	const requestInfo = {
		path: pathname,
		method: request.method,
		headers: requestHeaders
	};
	const errorContext = {
		routerKind: "App Router",
		routePath: routePath || pathname,
		routeType: overrides?.routeType ?? "render",
		renderSource: overrides?.renderSource ?? (request.headers.get("RSC") === "1" ? "react-server-components-payload" : "react-server-components"),
		revalidateReason: isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate")) ? "on-demand" : overrides?.revalidateReason
	};
	let loggedErrors = loggedErrorsByRequest.get(request);
	if (!loggedErrors) {
		loggedErrors = /* @__PURE__ */ new WeakSet();
		loggedErrorsByRequest.set(request, loggedErrors);
	}
	return createRscOnErrorHandler({
		attachDigest: errorContext.renderSource !== "server-rendering",
		errorContext,
		loggedErrors,
		reportRequestError(error, info, context) {
			reportRequestError(error, info, context);
		},
		requestInfo
	});
}
//#endregion
export { createAppRscOnErrorHandler };
