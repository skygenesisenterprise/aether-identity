import { getOrCreateAls } from "../shims/internal/als-registry.js";
import { isFullyBufferedBody, markFullyBufferedBody, preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { VINEXT_TRACE_BUFFERED_BODY_HEADER, VINEXT_TRACE_ERROR_HEADER, VINEXT_TRACE_ROUTE_HEADER } from "./headers.js";
import { frameworkTracer } from "./tracer.js";
import { getResponseStartCompletion } from "./response-start-tracing.js";
//#region src/server/request-tracing.ts
const activeRequestTrace = getOrCreateAls("vinext.requestTracing.als");
function setFrameworkRequestRoute(route, isRsc) {
	activeRequestTrace.getStore()?.setRoute(route, isRsc);
}
/** Relabel a request that routing rejected after it recorded the matched route. */
function replaceFrameworkRequestRoute(route) {
	activeRequestTrace.getStore()?.setRoute(route, void 0, true);
}
/** Forget the recorded route when routing resumes after rejecting it. */
function resetFrameworkRequestRoute() {
	activeRequestTrace.getStore()?.setRoute(void 0, void 0, true);
}
function updateResponseHeader(response, name, value) {
	try {
		if (value === void 0) response.headers.delete(name);
		else response.headers.set(name, value);
		return response;
	} catch {}
	const rebuilt = preserveFullyBufferedBodyMetadata(response, new Response(response.body, response));
	if (value === void 0) rebuilt.headers.delete(name);
	else rebuilt.headers.set(name, value);
	return rebuilt;
}
async function captureFrameworkRequestRoute(callback, onRoute) {
	let route;
	return {
		result: await activeRequestTrace.run({
			recordError() {},
			setRoute(nextRoute, _isRsc, replace) {
				if (replace || route === void 0 && nextRoute !== void 0) {
					route = nextRoute;
					onRoute?.(nextRoute);
				}
			}
		}, callback),
		route
	};
}
function attachFrameworkRequestRoute(response, route) {
	return updateResponseHeader(updateResponseHeader(response, VINEXT_TRACE_BUFFERED_BODY_HEADER, isFullyBufferedBody(response) ? "1" : void 0), VINEXT_TRACE_ROUTE_HEADER, route ? encodeURIComponent(route) : void 0);
}
function clearFrameworkRequestError(response) {
	return updateResponseHeader(response, VINEXT_TRACE_ERROR_HEADER, void 0);
}
function attachFrameworkRequestError(response, error) {
	const descriptor = error instanceof Error ? {
		message: error.message.slice(0, 2048),
		name: error.name.slice(0, 128)
	} : {
		message: String(error).slice(0, 2048),
		name: typeof error
	};
	return updateResponseHeader(response, VINEXT_TRACE_ERROR_HEADER, encodeURIComponent(JSON.stringify(descriptor)));
}
function consumeFrameworkRequestRoute(response) {
	const fullyBuffered = response.headers.get(VINEXT_TRACE_BUFFERED_BODY_HEADER) === "1";
	const encodedRoute = response.headers.get(VINEXT_TRACE_ROUTE_HEADER);
	if (encodedRoute !== null) try {
		const route = decodeURIComponent(encodedRoute);
		if (route.startsWith("/")) setFrameworkRequestRoute(route);
	} catch {}
	const encodedError = response.headers.get(VINEXT_TRACE_ERROR_HEADER);
	if (encodedError !== null) try {
		const descriptor = JSON.parse(decodeURIComponent(encodedError));
		if (typeof descriptor.message === "string" && typeof descriptor.name === "string") {
			const error = new Error(descriptor.message);
			error.name = descriptor.name;
			activeRequestTrace.getStore()?.recordError(error);
		}
	} catch {}
	const cleaned = updateResponseHeader(updateResponseHeader(updateResponseHeader(response, VINEXT_TRACE_BUFFERED_BODY_HEADER, void 0), VINEXT_TRACE_ROUTE_HEADER, void 0), VINEXT_TRACE_ERROR_HEADER, void 0);
	return fullyBuffered ? markFullyBufferedBody(cleaned) : cleaned;
}
function traceFrameworkRequest(input) {
	if (activeRequestTrace.getStore() && !input.detached) return input.callback();
	const method = input.method.toUpperCase();
	const trace = () => frameworkTracer.withPropagatedContext(input.headers, () => {
		const parentSpan = frameworkTracer.getActiveScopeSpan();
		let resolveResult;
		let rejectResult;
		const resultPromise = new Promise((resolve, reject) => {
			resolveResult = resolve;
			rejectResult = reject;
		});
		frameworkTracer.trace({
			attributes: {
				"http.method": method,
				"http.target": input.target
			},
			kind: "server",
			name: method,
			type: "BaseServer.handleRequest"
		}, async (span) => {
			let carriedError;
			let route;
			let isRsc = input.isRsc ?? false;
			let result;
			let spanFinalized = false;
			const finalizeSpan = () => {
				if (spanFinalized) return;
				spanFinalized = true;
				finalizeFrameworkRequestSpan({
					carriedError,
					input,
					isRsc,
					method,
					parentSpan,
					result,
					route,
					span
				});
			};
			try {
				result = await activeRequestTrace.run({
					recordError(error) {
						carriedError = error;
					},
					setRoute(nextRoute, nextIsRsc, replace) {
						if (replace || route === void 0 && nextRoute !== void 0) route = nextRoute;
						if (nextIsRsc !== void 0) isRsc = nextIsRsc;
					}
				}, input.callback);
				finalizeSpan();
				if (result instanceof Response && result.body && !result.body.locked && !isFullyBufferedBody(result)) {
					let finishBody;
					let failBody;
					const bodyCompletion = new Promise((resolve, reject) => {
						finishBody = resolve;
						failBody = reject;
					});
					result = wrapResponseBody(result, finishBody, failBody);
					resolveResult(result);
					await bodyCompletion;
					return result;
				}
				resolveResult(result);
				if (result instanceof Response) await getResponseStartCompletion(result);
				return result;
			} catch (error) {
				finalizeSpan();
				rejectResult(error);
				throw error;
			}
		}).catch(() => {});
		return resultPromise;
	});
	return input.detached ? frameworkTracer.runWithDetachedContext(trace) : trace();
}
function finalizeFrameworkRequestSpan(options) {
	const { carriedError, input, isRsc, method, parentSpan, result, route, span } = options;
	const status = input.getStatus(result);
	span.setAttributes({
		"http.status_code": status,
		"next.rsc": isRsc
	});
	if (status !== void 0 && status >= 500) {
		span.setErrorStatus();
		span.setAttribute("error.type", String(status));
	}
	if (carriedError) {
		span.recordException(carriedError);
		if (status === void 0 || status < 500) {
			span.setAttribute("error.type", carriedError.name);
			span.setErrorStatus(carriedError.message);
		}
	}
	const name = route ? `${isRsc ? "RSC " : ""}${method} ${route}` : `${isRsc ? "RSC " : ""}${method}`;
	if (route) {
		span.setAttributes({
			"http.route": route,
			"next.route": route
		});
		parentSpan?.setAttribute("http.route", route);
	}
	span.updateName(name);
}
function wrapResponseBody(response, onConsumed, onError) {
	return new Response(deferUntilStreamConsumed(response.body, onConsumed, onError), response);
}
//#endregion
export { attachFrameworkRequestError, attachFrameworkRequestRoute, captureFrameworkRequestRoute, clearFrameworkRequestError, consumeFrameworkRequestRoute, replaceFrameworkRequestRoute, resetFrameworkRequestRoute, setFrameworkRequestRoute, traceFrameworkRequest };
