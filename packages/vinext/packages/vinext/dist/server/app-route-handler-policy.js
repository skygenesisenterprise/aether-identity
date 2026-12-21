import { isPossibleAppRouteActionRequest } from "./app-action-request.js";
import { parseNextHttpErrorDigest, parseNextRedirectDigest } from "./next-error-digest.js";
import { buildRouteHandlerAllowHeader, collectRouteHandlerMethods } from "./app-route-handler-runtime.js";
//#region src/server/app-route-handler-policy.ts
function getAppRouteHandlerRevalidateSeconds(handler) {
	const { revalidate } = handler;
	if (revalidate === false) return Infinity;
	if (typeof revalidate === "number" && Number.isFinite(revalidate) && revalidate >= 0) return revalidate;
	if (revalidate !== void 0) return null;
	if (handler.dynamic === "force-static" || handler.dynamic === "error" || typeof handler.generateStaticParams === "function") return Infinity;
	return null;
}
function hasAppRouteHandlerDefaultExport(handler) {
	return typeof handler.default === "function";
}
/** Match Next.js methods that force an App Route out of static generation. */
function hasNonStaticAppRouteHandlerMethods(handler) {
	return Boolean(handler.POST || handler.PUT || handler.DELETE || handler.PATCH || handler.OPTIONS);
}
/**
* How a dynamic App Route admits params outside its `generateStaticParams`.
* Next.js enforces `dynamicParams = false` through the route's prerender
* manifest entry. Dev writes that entry from `generateStaticParams`.
* A production build leaves out routes that bail out of static generation,
* and lists a route without `generateStaticParams` only when it is static.
* Edge routes never prerender, so they have no entry.
*
* Non-static methods bail out only while a generated path prerenders, so
* Next.js still lists such a route when its generator returns no params.
* vinext doesn't run the generator per request to find that case: as soon
* as it lists one param, Next.js serves every param too.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/index.ts
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/templates/app-route.ts
*/
function resolveAppRouteHandlerStaticParamsEnforcement(handler, isProduction) {
	if (handler.dynamicParams !== false) return "skip";
	const hasGenerateStaticParams = typeof handler.generateStaticParams === "function";
	if (!isProduction) return hasGenerateStaticParams ? "enforce" : "skip";
	if (handler.runtime === "edge" || handler.runtime === "experimental-edge") return "skip";
	if (handler.dynamic === "force-dynamic" || handler.revalidate === 0) return "skip";
	if (!hasGenerateStaticParams) return handler.dynamic === "force-static" || handler.dynamic === "error" ? "enforce" : "skip";
	return hasNonStaticAppRouteHandlerMethods(handler) ? "skip" : "enforce";
}
function resolveAppRouteHandlerMethod(handler, method) {
	const exportedMethods = collectRouteHandlerMethods(handler);
	const allowHeaderForOptions = buildRouteHandlerAllowHeader(exportedMethods);
	const shouldAutoRespondToOptions = method === "OPTIONS" && typeof handler.OPTIONS !== "function";
	let handlerFn = typeof handler[method] === "function" ? handler[method] : void 0;
	let isAutoHead = false;
	if (method === "HEAD" && typeof handler.HEAD !== "function" && typeof handler.GET === "function") {
		handlerFn = handler.GET;
		isAutoHead = true;
	}
	return {
		allowHeaderForOptions,
		exportedMethods,
		handlerFn,
		isAutoHead,
		shouldAutoRespondToOptions
	};
}
function shouldReadAppRouteHandlerCache(options) {
	return options.isProduction && options.revalidateSeconds !== null && options.revalidateSeconds > 0 && options.dynamicConfig !== "force-dynamic" && !options.isDraftMode && !options.isKnownDynamic && (options.method === "GET" || options.isAutoHead) && typeof options.handlerFn === "function";
}
function shouldApplyAppRouteHandlerRevalidateHeader(options) {
	return options.revalidateSeconds !== null && !options.isDraftMode && !options.dynamicUsedInHandler && (options.method === "GET" || options.isAutoHead) && !options.handlerSetCachePolicy;
}
/**
* Next.js consumes the full body before completing static generation for an
* App Route. Keep that completion boundary for every response that can still
* receive a public framework cache policy, including
* `revalidate = false` (represented by Infinity).
*/
function shouldCompleteAppRouteHandlerResponse(options) {
	return options.isProduction && (options.revalidateSeconds !== null && options.revalidateSeconds > 0 || options.requiresCompletedResponseAdmission === true || options.hasExplicitCacheablePolicy === true) && options.dynamicConfig !== "force-dynamic" && !options.isDraftMode && !options.dynamicUsedInHandler && (options.method === "GET" || options.isAutoHead);
}
function shouldWriteAppRouteHandlerCache(options) {
	return options.isProduction && options.revalidateSeconds !== null && options.revalidateSeconds > 0 && options.dynamicConfig !== "force-dynamic" && !options.isDraftMode && !options.dynamicUsedInHandler && (options.method === "GET" || options.isAutoHead);
}
function resolveAppRouteHandlerSpecialError(error, options) {
	if (!(error && typeof error === "object" && "digest" in error)) return null;
	const digest = String(error.digest);
	const redirect = parseNextRedirectDigest(digest);
	if (redirect) return {
		kind: "redirect",
		location: redirect.url,
		statusCode: options?.isAction ? 303 : redirect.status
	};
	const httpError = parseNextHttpErrorDigest(digest);
	if (httpError) return {
		kind: "status",
		statusCode: httpError.status
	};
	return null;
}
//#endregion
export { getAppRouteHandlerRevalidateSeconds, hasAppRouteHandlerDefaultExport, hasNonStaticAppRouteHandlerMethods, isPossibleAppRouteActionRequest, resolveAppRouteHandlerMethod, resolveAppRouteHandlerSpecialError, resolveAppRouteHandlerStaticParamsEnforcement, shouldApplyAppRouteHandlerRevalidateHeader, shouldCompleteAppRouteHandlerResponse, shouldReadAppRouteHandlerCache, shouldWriteAppRouteHandlerCache };
