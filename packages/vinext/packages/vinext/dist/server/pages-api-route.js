import { internalServerErrorResponse } from "./http-error-responses.js";
import { cloneRequestWithUrl } from "./request-pipeline.js";
import { getRequestExecutionContext, runWithExecutionContext } from "../shims/request-context.js";
import "./server-globals.js";
import { NextRequest } from "../shims/server.js";
import { markRouteCacheabilityExplicitResponsePolicy } from "../shims/cacheability-classification.js";
import { hasCdnResponsePolicy } from "./cache-control.js";
import { mergeRouteParamsIntoQuery, parseQueryString, urlQueryToSearchParams } from "../utils/query.js";
import { tracePagesApiHandler } from "./pages-execution-tracing.js";
import { resolveBodyParserConfig } from "./pages-body-parser-config.js";
import { PagesBodyParseError } from "./pages-media-type.js";
import { createPagesApiReqRes, markVinextStreamedApiResponse, parsePagesApiBody } from "./pages-node-compat.js";
import { finalizeEdgeApiResponse, isEdgeApiRuntime } from "./edge-api-runtime.js";
//#region src/server/pages-api-route.ts
function resolveModuleRuntime(module) {
	return module.runtime ?? module.config?.runtime;
}
function buildPagesApiQuery(url, params) {
	return mergeRouteParamsIntoQuery(parseQueryString(url), params);
}
function createEdgeApiRequest(request, url, params) {
	const resolvedUrl = new URL(request.url);
	resolvedUrl.search = urlQueryToSearchParams(buildPagesApiQuery(url, params)).toString();
	const resolvedUrlString = resolvedUrl.toString();
	return resolvedUrlString === request.url ? request : cloneRequestWithUrl(request, resolvedUrlString);
}
function isEdgeApiRouteModule(module) {
	return typeof module.default === "function" && isEdgeApiRuntime(resolveModuleRuntime(module));
}
function isNodeApiRouteModule(module) {
	return typeof module.default === "function" && !isEdgeApiRuntime(resolveModuleRuntime(module));
}
function withInitialResponseHeaders(response, initialResponseHeaders) {
	if (!initialResponseHeaders || !initialResponseHeaders.keys().next().value) return response;
	const headers = new Headers(initialResponseHeaders);
	for (const [name, value] of response.headers) if (name !== "set-cookie") headers.set(name, value);
	for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
async function handlePagesApiRoute(options) {
	const run = async () => {
		const response = await _handlePagesApiRoute(options);
		if (hasCdnResponsePolicy(response.headers)) markRouteCacheabilityExplicitResponsePolicy();
		return response;
	};
	return options.ctx ? runWithExecutionContext(options.ctx, run) : run();
}
async function _handlePagesApiRoute(options) {
	if (!options.match) return new Response("404 - API route not found", { status: 404 });
	const { route, params } = options.match;
	try {
		if (isEdgeApiRouteModule(route.module)) {
			const handler = route.module.default;
			const nextRequest = new NextRequest(createEdgeApiRequest(options.request, options.url, params), options.nextConfig ? { nextConfig: {
				basePath: options.nextConfig.basePath,
				i18n: options.nextConfig.i18n ?? void 0,
				trailingSlash: options.nextConfig.trailingSlash,
				skipTrailingSlashRedirect: options.nextConfig.skipTrailingSlashRedirect
			} } : void 0);
			const response = await tracePagesApiHandler(route.pattern, () => handler(nextRequest));
			if (response instanceof Response) return withInitialResponseHeaders(finalizeEdgeApiResponse(response, options.edgeRuntime ?? "worker"), options.initialResponseHeaders);
			throw new Error("Edge API route did not return a Response");
		}
		if (!isNodeApiRouteModule(route.module)) return withInitialResponseHeaders(new Response("API route does not export a default function", { status: 500 }), options.initialResponseHeaders);
		const handler = route.module.default;
		const query = buildPagesApiQuery(options.url, params);
		const bodyParserConfig = resolveBodyParserConfig(route.module.config);
		const body = bodyParserConfig.enabled ? await parsePagesApiBody(options.request, bodyParserConfig.sizeLimit) : void 0;
		const { req, res, responsePromise } = createPagesApiReqRes({
			allowedRevalidateHeaderKeys: options.nextConfig?.allowedRevalidateHeaderKeys,
			body,
			initialResponseHeaders: options.initialResponseHeaders,
			query,
			request: options.request,
			trustedRevalidateOrigin: options.trustedRevalidateOrigin,
			url: options.url
		});
		let resWasPiped = false;
		res.once("pipe", () => {
			resWasPiped = true;
		});
		const externalResolver = route.module.config?.api?.externalResolver || false;
		const completeHandler = () => {
			if (!externalResolver && !resWasPiped && !res.headersSent) res.end();
		};
		const finalizeResponse = (response) => {
			if (!res.writableEnded) markVinextStreamedApiResponse(response);
			return response;
		};
		const settleHandlerError = (error) => {
			const normalizedError = error instanceof Error ? error : new Error(String(error));
			if (!res.headersSent) return {
				type: "error",
				error: normalizedError
			};
			res.destroy(normalizedError);
			throw normalizedError;
		};
		const responseReady = responsePromise.then((response) => ({
			type: "response",
			response
		}));
		const handlerCompletion = Promise.resolve().then(() => tracePagesApiHandler(route.pattern, () => handler(req, res), { recordErrors: options.edgeRuntime !== "node" })).then(() => ({ type: "handler" }), settleHandlerError);
		const firstSettled = await Promise.race([responseReady, handlerCompletion]);
		if (firstSettled.type === "response") {
			const handlerLifecycle = handlerCompletion.then(completeHandler, (error) => options.reportRequestError?.(error, route.pattern));
			const executionContext = getRequestExecutionContext();
			if (!executionContext?.skipsPagesApiHandlerWaitUntil) executionContext?.waitUntil(handlerLifecycle);
			return finalizeResponse(firstSettled.response);
		}
		if (firstSettled.type === "error") {
			await options.reportRequestError?.(firstSettled.error, route.pattern);
			res.statusCode = 500;
			res.end("Internal Server Error");
			return finalizeResponse(await responsePromise);
		}
		completeHandler();
		return finalizeResponse(await responsePromise);
	} catch (error) {
		if (error instanceof PagesBodyParseError) return withInitialResponseHeaders(new Response(error.message, {
			status: error.statusCode,
			statusText: error.message
		}), options.initialResponseHeaders);
		await options.reportRequestError?.(error instanceof Error ? error : new Error(String(error)), route.pattern);
		return withInitialResponseHeaders(internalServerErrorResponse(), options.initialResponseHeaders);
	}
}
//#endregion
export { handlePagesApiRoute };
