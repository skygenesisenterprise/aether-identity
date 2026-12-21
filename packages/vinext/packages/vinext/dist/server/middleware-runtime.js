import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import "../utils/protocol-headers.js";
import { shouldKeepMiddlewareHeader } from "../utils/middleware-request-headers.js";
import { normalizeHost } from "../config/request-context.js";
import { addBasePathToPathname, hasBasePath, removeTrailingSlash, stripBasePath } from "../utils/base-path.js";
import { MIDDLEWARE_REWRITE_HEADER } from "./headers.js";
import { badRequestResponse, internalServerErrorResponse } from "./http-error-responses.js";
import { isOpenRedirectShaped } from "./open-redirect.js";
import { dropEmptyMiddlewareSetCookie, processMiddlewareHeaders } from "./request-pipeline.js";
import { normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { getRequestExecutionContext, runWithExecutionContext } from "../shims/request-context.js";
import "./server-globals.js";
import { NextFetchEvent, NextRequest } from "../shims/server.js";
import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { normalizePath } from "./normalize-path.js";
import { matchesMiddleware, matchesMiddlewarePathname } from "./middleware-matcher.js";
import { normalizeDefaultLocalePathname } from "./pages-i18n.js";
import { nextDataMiddlewareMatchPathname } from "./pages-data-route.js";
import { reportRequestError } from "./instrumentation.js";
import { isValidNavigationSignalError } from "../utils/navigation-signal.js";
import { frameworkTracer } from "./tracer.js";
import { logRequestError } from "./request-error-log.js";
//#region src/server/middleware-runtime.ts
function reportProxyError(options, error) {
	const url = new URL(options.request.url);
	return reportRequestError(error, {
		path: url.pathname + url.search,
		method: options.request.method,
		headers: Object.fromEntries(options.request.headers.entries())
	}, {
		routerKind: "Pages Router",
		routePath: "/proxy",
		routeType: "proxy",
		revalidateReason: void 0
	});
}
function isMiddlewareHandler(value) {
	return typeof value === "function";
}
function isMiddlewareConfigExport(value) {
	return !!value && typeof value === "object";
}
function middlewareExpectedExport(isProxy) {
	return isProxy ? "proxy" : "middleware";
}
function middlewareDisplayPath(filePath) {
	const fileName = path.basename(filePath);
	return path.basename(path.dirname(filePath)) === "src" ? `./src/${fileName}` : `./${fileName}`;
}
function createMiddlewareMissingExportError(filePath, isProxy) {
	const expectedExport = middlewareExpectedExport(isProxy);
	const displayPath = filePath ? middlewareDisplayPath(filePath) : void 0;
	const resolvedPath = displayPath ? ` "${displayPath}"` : "";
	const migrationReason = isProxy ? "- You are migrating from `middleware` to `proxy`, but haven't updated the exported function.\n" : "";
	return /* @__PURE__ */ new Error(`The file${resolvedPath} must export a function, either as a default export or as a named "${expectedExport}" export.\nThis function is what Next.js runs for every request handled by this ${isProxy ? "proxy (previously called middleware)" : "middleware"}.\n\nWhy this happens:\n` + migrationReason + `- The file exists but doesn't export a function.
- The export is not a function (e.g., an object or constant).
- There's a syntax error preventing the export from being recognized.

To fix it:
- Ensure this file has either a default or "${expectedExport}" function export.\n\nLearn more: https://nextjs.org/docs/messages/middleware-to-proxy`);
}
function resolveMiddlewareModuleHandler(mod, options) {
	const handler = options.isProxy ? mod.proxy ?? mod.default : mod.middleware ?? mod.default;
	if (isMiddlewareHandler(handler)) return handler;
	throw createMiddlewareMissingExportError(options.filePath, options.isProxy);
}
function middlewareMatcher(mod) {
	const config = mod.config;
	if (!isMiddlewareConfigExport(config)) return void 0;
	return config.matcher;
}
const MIDDLEWARE_MESSAGE_HEADER_NAMES = [
	"accept-encoding",
	"connection",
	"content-encoding",
	"content-length",
	"expect",
	"keep-alive",
	"keepalive",
	"transfer-encoding"
];
function deleteMiddlewareMessageHeaders(headers) {
	for (const name of MIDDLEWARE_MESSAGE_HEADER_NAMES) headers.delete(name);
}
function processMiddlewareResponseHeaders(headers) {
	processMiddlewareHeaders(headers);
	deleteMiddlewareMessageHeaders(headers);
}
function stripMiddlewareHeadersFromResponse(response) {
	const headers = new Headers(response.headers);
	processMiddlewareResponseHeaders(headers);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}
/**
* Make a same-host URL relative to the request origin unless removing the
* origin would create a protocol-relative redirect. Cross-origin URLs are
* returned unchanged. Based on Next.js's `getRelativeURL` behaviour:
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/relativize-url.ts
*/
function relativizeLocation(location, requestUrl) {
	let parsed;
	try {
		parsed = new URL(location, requestUrl);
	} catch {
		return location;
	}
	const base = new URL(requestUrl);
	if (parsed.origin !== base.origin) return parsed.toString();
	if (isOpenRedirectShaped(parsed.pathname)) return parsed.toString();
	return parsed.pathname + parsed.search + parsed.hash;
}
/**
* Translate a middleware redirect Response into the soft-redirect protocol
* used by Next.js for `_next/data` requests: a 200 OK with the redirect target
* carried in the `x-nextjs-redirect` header. The client router consumes this
* header to perform the navigation, avoiding CORS issues that would arise from
* an actual cross-origin HTTP redirect on a data fetch.
*
* Reference: packages/next/src/server/web/adapter.ts
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/web/adapter.ts
*/
function dataRedirectResponse(target, originalResponse) {
	const headers = new Headers(originalResponse.headers);
	processMiddlewareResponseHeaders(headers);
	headers.delete("Location");
	headers.set("x-nextjs-redirect", target);
	return new Response(null, {
		status: 200,
		headers
	});
}
function collectMiddlewareHeaders(response) {
	const responseHeaders = new Headers();
	for (const [key, value] of response.headers) if (!key.startsWith("x-middleware-") || shouldKeepMiddlewareHeader(key)) responseHeaders.append(key, value);
	dropEmptyMiddlewareSetCookie(responseHeaders);
	deleteMiddlewareMessageHeaders(responseHeaders);
	return responseHeaders;
}
function drainFetchEvent(fetchEvent) {
	const waitUntilPromises = fetchEvent.waitUntilPromises;
	const drained = fetchEvent.drainWaitUntil();
	const executionContext = getRequestExecutionContext();
	if (executionContext) executionContext.waitUntil(drained);
	return waitUntilPromises;
}
function resolveMiddlewarePathname(request) {
	const url = new URL(request.url);
	try {
		return normalizePath(normalizePathnameForRouteMatchStrict(url.pathname));
	} catch {
		return badRequestResponse();
	}
}
/** The same path and query on another origin. */
function withOrigin(url, origin) {
	const result = new URL(origin);
	if (result.origin === url.origin) return url;
	result.pathname = url.pathname;
	result.search = url.search;
	return result;
}
function createNextRequest(request, url, i18nConfig, basePath, trailingSlash, hadBasePath, requestBodyAlreadyIsolated = false, skipTrailingSlashRedirect = false) {
	let mwRequest = !requestBodyAlreadyIsolated && request.body && !request.bodyUsed ? request.clone() : request;
	const requestPathname = url.pathname;
	const mwPathname = basePath && hadBasePath && !hasBasePath(requestPathname, basePath) ? addBasePathToPathname(requestPathname, basePath) : requestPathname;
	if (mwPathname !== url.pathname || url.href !== request.url) {
		const mwUrl = new URL(url);
		mwUrl.pathname = mwPathname;
		mwRequest = new Request(mwUrl, mwRequest);
	}
	const nextConfig = basePath || i18nConfig || trailingSlash || skipTrailingSlashRedirect ? {
		basePath: basePath ?? "",
		i18n: i18nConfig ?? void 0,
		trailingSlash: trailingSlash ?? void 0,
		skipTrailingSlashRedirect
	} : void 0;
	const requestUrl = new URL(request.url);
	const requestHost = requestUrl.origin === url.origin ? void 0 : requestUrl.host;
	const nextRequest = mwRequest instanceof NextRequest && (!mwRequest.body || mwRequest.bodyUsed) ? mwRequest : new NextRequest(mwRequest, nextConfig ? {
		nextConfig,
		requestHost
	} : void 0);
	if (mwRequest !== request && mwRequest.body && !mwRequest.bodyUsed && !mwRequest.body.locked) mwRequest.body.cancel().catch(() => {});
	return nextRequest;
}
function releaseMiddlewareRequestBody(request, waitUntilPromises, retainedByResponse = false) {
	const body = request.body;
	if (!body || retainedByResponse) return;
	const cancel = () => {
		if (!body.locked) body.cancel().catch(() => {});
	};
	if (waitUntilPromises.length === 0) {
		cancel();
		return;
	}
	Promise.allSettled(waitUntilPromises).then(cancel);
}
function executeMiddleware(options) {
	return runInWorkStoreScope(() => executeMiddlewareModule(options));
}
async function executeMiddlewareModule(options) {
	const middlewareFn = resolveMiddlewareModuleHandler(options.module, {
		filePath: options.filePath,
		isProxy: options.isProxy
	});
	const normalizedPathname = options.normalizedPathname ?? resolveMiddlewarePathname(options.request);
	if (normalizedPathname instanceof Response) return {
		continue: false,
		response: normalizedPathname
	};
	const requestUrl = new URL(options.request.url);
	const requestPathname = requestUrl.pathname;
	const hadBasePath = options.hadBasePath ?? (!options.basePath || hasBasePath(requestPathname, options.basePath));
	const matchPathname = options.basePath ? stripBasePath(normalizedPathname, options.basePath) : normalizedPathname;
	const encodedRequestPathname = removeTrailingSlash(normalizePath(requestPathname));
	const matcher = middlewareMatcher(options.module);
	const prepareMatcherPathname = (candidate) => {
		if (!options.basePath) return candidate;
		if (hasBasePath(candidate, options.basePath)) return stripBasePath(candidate, options.basePath);
		if (candidate.length === options.basePath.length + 1 && candidate.startsWith(options.basePath) && (candidate.endsWith("?") || candidate.endsWith("#"))) return "/";
		if (options.hadBasePath === true) return candidate;
		return matcher === void 0 ? candidate : null;
	};
	const isStaleDataRequest = options.isDataRequest === true && options.isStaleDataRequest === true;
	const toPageMatcherPathname = (candidate) => candidate !== null && options.isDataRequest && !isStaleDataRequest ? nextDataMiddlewareMatchPathname(candidate) ?? candidate : candidate;
	const toMatchPathnames = (candidate) => {
		const encoded = toPageMatcherPathname(prepareMatcherPathname(candidate));
		let decoded = encoded;
		try {
			if (encoded !== null) decoded = decodeURIComponent(encoded);
			else if (!options.i18nConfig) decoded = toPageMatcherPathname(prepareMatcherPathname(decodeURIComponent(candidate)));
		} catch {}
		return {
			decoded,
			encoded
		};
	};
	const { decoded: decodedMatchPathname, encoded: encodedMatchPathname } = toMatchPathnames(encodedRequestPathname);
	let localeContext;
	if (isStaleDataRequest) localeContext = { kind: "next-data" };
	else if (options.i18nConfig && encodedMatchPathname !== null) {
		const hostname = normalizeHost(options.request.headers.get("host"), requestUrl.hostname);
		const firstSegment = encodedMatchPathname.split("/", 3)[1];
		if (firstSegment !== void 0 && options.i18nConfig.locales.some((locale) => locale.toLowerCase() === firstSegment.toLowerCase())) localeContext = { kind: "literal" };
		else localeContext = normalizeDefaultLocalePathname(encodedMatchPathname, options.i18nConfig, { hostname }) === encodedMatchPathname ? { kind: "internal" } : {
			defaultLocale: normalizeDefaultLocalePathname("/", options.i18nConfig, { hostname }).slice(1),
			kind: "defaulted"
		};
	}
	const slashedRequestPathname = normalizePath(requestPathname);
	const requestedMatchPathnames = slashedRequestPathname !== encodedRequestPathname ? toMatchPathnames(slashedRequestPathname) : {
		decoded: decodedMatchPathname,
		encoded: encodedMatchPathname
	};
	const candidatePathnames = [];
	if (requestedMatchPathnames.encoded !== null) candidatePathnames.push(requestedMatchPathnames.encoded);
	if (requestedMatchPathnames.decoded !== null && requestedMatchPathnames.decoded !== requestedMatchPathnames.encoded) candidatePathnames.push(requestedMatchPathnames.decoded);
	const requestedLocaleContext = options.restoreLocaleRootTrailingSlash && localeContext?.kind === "defaulted" ? {
		...localeContext,
		restoreRootTrailingSlash: true
	} : localeContext;
	if (candidatePathnames.some((candidate) => matchesMiddlewarePathname(candidate, matcher, options.i18nConfig, requestedLocaleContext))) options.onPathMatch?.();
	if (!candidatePathnames.some((candidate) => matchesMiddleware(candidate, matcher, options.request, options.i18nConfig, requestedLocaleContext))) return { continue: true };
	options.onMatch?.();
	const middlewareUrl = withOrigin(requestUrl, getRequestExecutionContext()?.middlewareOrigin ?? requestUrl.origin);
	const nextRequest = createNextRequest(options.request, middlewareUrl, options.i18nConfig, options.basePath, options.trailingSlash, hadBasePath, options.requestBodyAlreadyIsolated, options.skipTrailingSlashRedirect);
	if (options.isDataRequest) Object.defineProperty(nextRequest, "__isData", {
		enumerable: false,
		value: true
	});
	const fetchEvent = new NextFetchEvent({ page: removeTrailingSlash(matchPathname) });
	let response;
	try {
		response = await frameworkTracer.runWithDetachedContext(() => frameworkTracer.withPropagatedContext(options.request.headers, () => frameworkTracer.trace({
			attributes: {
				"http.method": options.request.method,
				"http.target": nextRequest.nextUrl.pathname
			},
			name: `middleware ${options.request.method}`,
			type: "Middleware.execute"
		}, () => middlewareFn(nextRequest, fetchEvent))));
	} catch (e) {
		const isDevelopmentNavigationSignal = process.env.NODE_ENV !== "production" && isValidNavigationSignalError(e);
		if (isDevelopmentNavigationSignal && e instanceof Error) e.message = `Next.js navigation API is not allowed to be used in ${options.isProxy ? "Proxy" : "Middleware"}.`;
		if (isDevelopmentNavigationSignal) console.error("[vinext] Middleware error:", e);
		else {
			logRequestError("[vinext] Middleware error:", e);
			await reportProxyError(options, e);
		}
		const waitUntilPromises = drainFetchEvent(fetchEvent);
		releaseMiddlewareRequestBody(nextRequest, waitUntilPromises);
		const message = options.includeErrorDetails ? "Middleware Error: " + (e instanceof Error ? e.message : String(e)) : "Internal Server Error";
		return {
			continue: false,
			response: internalServerErrorResponse(message),
			waitUntilPromises
		};
	}
	const waitUntilPromises = drainFetchEvent(fetchEvent);
	if (!response) {
		releaseMiddlewareRequestBody(nextRequest, waitUntilPromises);
		return {
			continue: true,
			waitUntilPromises
		};
	}
	if (response.status >= 300 && response.status < 400) {
		const location = response.headers.get("Location") ?? response.headers.get("location");
		if (location) {
			const relativeLocation = relativizeLocation(location, middlewareUrl.href);
			let normalizedLocation = relativeLocation;
			if (options.trailingSlash !== void 0 && !options.skipTrailingSlashRedirect) try {
				const loc = new URL(relativeLocation, middlewareUrl);
				if (loc.origin === middlewareUrl.origin) {
					const p = loc.pathname;
					let normalized = null;
					if (p !== "" && p !== "/") {
						if (options.trailingSlash) normalized = p.endsWith("/") ? null : p + "/";
						else normalized = p.endsWith("/") ? p.slice(0, -1) : null;
					}
					if (normalized !== null) {
						loc.pathname = normalized;
						normalizedLocation = relativizeLocation(loc.toString(), middlewareUrl.href);
					}
				}
			} catch {}
			if (options.isDataRequest) {
				releaseMiddlewareRequestBody(nextRequest, waitUntilPromises);
				return {
					continue: false,
					response: dataRedirectResponse(normalizedLocation, response),
					waitUntilPromises
				};
			}
			const responseHeaders = new Headers(response.headers);
			responseHeaders.delete("location");
			processMiddlewareResponseHeaders(responseHeaders);
			const relativizedResponseHeaders = new Headers(response.headers);
			relativizedResponseHeaders.set("Location", normalizedLocation);
			const relativizedResponse = new Response(response.body, {
				status: response.status,
				statusText: response.statusText,
				headers: relativizedResponseHeaders
			});
			releaseMiddlewareRequestBody(nextRequest, waitUntilPromises, response.body === nextRequest.body);
			return {
				continue: false,
				redirectUrl: normalizedLocation,
				redirectStatus: response.status,
				response: stripMiddlewareHeadersFromResponse(relativizedResponse),
				responseHeaders,
				waitUntilPromises
			};
		}
	}
	const rewriteUrl = response.headers.get(MIDDLEWARE_REWRITE_HEADER);
	if (rewriteUrl) {
		let rewritePath;
		let rewriteHadBasePath;
		try {
			const rewriteParsed = new URL(rewriteUrl, middlewareUrl);
			if (rewriteParsed.origin === middlewareUrl.origin) {
				rewriteHadBasePath = !options.basePath || hasBasePath(rewriteParsed.pathname, options.basePath);
				rewritePath = (options.basePath ? stripBasePath(rewriteParsed.pathname, options.basePath) : rewriteParsed.pathname) + rewriteParsed.search;
			} else rewritePath = rewriteParsed.href;
		} catch {
			rewritePath = rewriteUrl;
		}
		releaseMiddlewareRequestBody(nextRequest, waitUntilPromises);
		return {
			continue: true,
			rewriteUrl: rewritePath,
			rewriteHadBasePath,
			rewriteStatus: response.status !== 200 ? response.status : void 0,
			responseHeaders: collectMiddlewareHeaders(response),
			status: response.status !== 200 ? response.status : void 0,
			waitUntilPromises
		};
	}
	if (response.headers.get("x-middleware-next") === "1") {
		releaseMiddlewareRequestBody(nextRequest, waitUntilPromises);
		return {
			continue: true,
			responseHeaders: collectMiddlewareHeaders(response),
			status: response.status !== 200 ? response.status : void 0,
			waitUntilPromises
		};
	}
	releaseMiddlewareRequestBody(nextRequest, waitUntilPromises, response.body === nextRequest.body);
	return {
		continue: false,
		response: stripMiddlewareHeadersFromResponse(response),
		waitUntilPromises
	};
}
async function runGeneratedMiddleware(options) {
	let pathnameEligible = false;
	const run = async () => {
		const result = await executeMiddleware({
			...options,
			onPathMatch() {
				pathnameEligible = true;
				options.onPathMatch?.();
			}
		});
		if (pathnameEligible) result.pathnameEligible = true;
		return result;
	};
	return options.ctx ? runWithExecutionContext(options.ctx, run) : run();
}
//#endregion
export { createMiddlewareMissingExportError, executeMiddleware, resolveMiddlewareModuleHandler, runGeneratedMiddleware };
