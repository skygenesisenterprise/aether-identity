import { mergeMiddlewareResponseHeadersOntoResponse } from "./middleware-response-headers.js";
//#region src/server/app-route-handler-middleware-context.ts
/** Apply request-stage middleware response metadata to a route-handler response. */
function applyRouteHandlerMiddlewareContext(response, middlewareContext, options = {}) {
	if (!middlewareContext.headers && middlewareContext.status == null) return response;
	const responseHeaders = new Headers(response.headers);
	mergeMiddlewareResponseHeadersOntoResponse(responseHeaders, middlewareContext.headers, options);
	return new Response(response.body, {
		status: middlewareContext.status ?? response.status,
		statusText: response.statusText,
		headers: responseHeaders
	});
}
//#endregion
export { applyRouteHandlerMiddlewareContext };
