import { buildRequestHeadersFromMiddlewareResponse } from "../utils/middleware-request-headers.js";
import { addBasePathToPathname } from "../utils/base-path.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl } from "./request-pipeline.js";
import { NextRequest, RequestCookies, sealRequestCookies, sealRequestHeaders } from "../shims/server.js";
import { throwIfInsideCacheScope } from "../shims/internal/headers-state.js";
import { BUILT_IN_REQUEST_PROPERTIES } from "./app-route-request-built-ins.js";
//#region src/server/app-route-handler-runtime.ts
const BUILT_IN_REQUEST_PROPERTY_MAP = new Map(BUILT_IN_REQUEST_PROPERTIES.map((property) => [property.key, property]));
const ROUTE_HANDLER_HTTP_METHODS = [
	"GET",
	"HEAD",
	"POST",
	"PUT",
	"DELETE",
	"PATCH",
	"OPTIONS"
];
/**
* Checks whether a string is a recognized HTTP method for App Router route
* handlers. Invalid methods must be rejected with 400 before any auto-OPTIONS
* or 405 logic runs.
*
* @see https://github.com/vercel/next.js/blob/canary/packages/next/src/server/web/http.ts
*/
function isValidHTTPMethod(maybeMethod) {
	return ROUTE_HANDLER_HTTP_METHODS.includes(maybeMethod);
}
function collectRouteHandlerMethods(handler) {
	const methods = ROUTE_HANDLER_HTTP_METHODS.filter((method) => typeof handler[method] === "function");
	if (methods.includes("GET") && !methods.includes("HEAD")) methods.push("HEAD");
	return methods;
}
function buildRouteHandlerAllowHeader(exportedMethods) {
	const allow = new Set(exportedMethods);
	allow.add("OPTIONS");
	return Array.from(allow).sort().join(", ");
}
const _KNOWN_DYNAMIC_APP_ROUTE_HANDLERS_KEY = Symbol.for("vinext.appRouteHandlerRuntime.knownDynamicHandlers");
const _g = globalThis;
const knownDynamicAppRouteHandlers = _g[_KNOWN_DYNAMIC_APP_ROUTE_HANDLERS_KEY] ??= /* @__PURE__ */ new Set();
function isKnownDynamicAppRoute(pattern) {
	return knownDynamicAppRouteHandlers.has(pattern);
}
function markKnownDynamicAppRoute(pattern) {
	knownDynamicAppRouteHandlers.add(pattern);
}
function bindMethodIfNeeded(value, target) {
	return typeof value === "function" ? value.bind(target) : value;
}
function hasSamePropertyImplementation(current, original) {
	return Object.is(current.value, original.value) && current.get === original.get && current.set === original.set;
}
function getResolvedPropertyDescriptor(target, prop) {
	let current = target;
	while (current !== null) {
		const descriptor = Reflect.getOwnPropertyDescriptor(current, prop);
		if (descriptor !== void 0) return descriptor;
		current = Reflect.getPrototypeOf(current);
	}
}
function getRequestProperty(target, prop, receiver, builtInProperties) {
	const originalProperty = builtInProperties.get(prop);
	const currentProperty = originalProperty === void 0 ? void 0 : getResolvedPropertyDescriptor(target, prop);
	const bindingTarget = currentProperty !== void 0 && originalProperty !== void 0 && hasSamePropertyImplementation(currentProperty, originalProperty) ? target : receiver;
	return bindMethodIfNeeded(Reflect.get(target, prop, bindingTarget), bindingTarget);
}
function buildNextConfig(options) {
	if (!options.basePath && !options.i18n && !options.trailingSlash && !options.skipTrailingSlashRedirect) return null;
	return {
		basePath: options.basePath,
		i18n: options.i18n ?? void 0,
		trailingSlash: options.trailingSlash,
		skipTrailingSlashRedirect: options.skipTrailingSlashRedirect
	};
}
/**
* Undici's Request follows its input's signal through a WeakRef, and so does
* every clone between the host signal and the handler's request. A handler
* that only listens on `request.signal` (e.g. to stop a stream) would miss the
* abort once GC collects any of them, so the request stays reachable for as
* long as the host signal is.
*
* The request must not follow the host signal itself, though. Undici registers
* every Request in a FinalizationRegistry whose held value strongly references
* the followed signal, so the registry would keep the host signal (the WeakMap
* key) and therefore the request alive forever. It follows a relay instead,
* which the host signal aborts through a strong listener.
*/
const requestsByHostSignal = /* @__PURE__ */ new WeakMap();
function retainWhileSignalLives(signal, request) {
	const requests = requestsByHostSignal.get(signal);
	if (requests) requests.push(request);
	else requestsByHostSignal.set(signal, [request]);
}
function followHostSignal(signal) {
	const relay = new AbortController();
	if (signal.aborted) relay.abort(signal.reason);
	else signal.addEventListener("abort", () => relay.abort(signal.reason), { once: true });
	return relay.signal;
}
function createForceStaticNextRequest(input, nextConfig, signal) {
	const read = (key) => {
		const descriptor = BUILT_IN_REQUEST_PROPERTY_MAP.get(key)?.descriptor;
		if (descriptor?.get) return descriptor.get.call(input);
		return Reflect.get(input, key, input);
	};
	return new NextRequest(cleanStaticUrl(read("url")), {
		method: read("method"),
		headers: new Headers(),
		cache: read("cache"),
		credentials: read("credentials"),
		integrity: read("integrity"),
		keepalive: read("keepalive"),
		mode: read("mode"),
		redirect: read("redirect"),
		referrer: read("referrer"),
		referrerPolicy: read("referrerPolicy"),
		signal: signal ?? read("signal"),
		nextConfig: nextConfig ?? void 0
	});
}
function cleanStaticUrl(url) {
	const cleanUrl = new URL(url);
	cleanUrl.protocol = "http:";
	cleanUrl.host = "localhost:3000";
	cleanUrl.username = "";
	cleanUrl.password = "";
	cleanUrl.search = "";
	cleanUrl.hash = "";
	return cleanUrl.href;
}
function readEmptyBodyAsArrayBuffer() {
	return new Response(null).arrayBuffer();
}
function readEmptyBodyAsBlob() {
	return new Response(null).blob();
}
function readEmptyBodyAsBytes() {
	return new Response(null).bytes();
}
function readEmptyBodyAsFormData() {
	return new Response(null).formData();
}
function readEmptyBodyAsJson() {
	return new Response(null).json();
}
function readEmptyBodyAsText() {
	return new Response(null).text();
}
function createTrackedAppRouteRequest(request, options = {}) {
	let didAccessDynamicRequest = false;
	const requestMode = options.requestMode ?? "auto";
	const nextConfig = buildNextConfig(options);
	const markDynamicAccess = (access, trackedByNext) => {
		if (trackedByNext && requestMode !== "force-dynamic") throwIfInsideCacheScope(access);
		didAccessDynamicRequest = true;
		options.onDynamicAccess?.(access);
	};
	const isNextDynamicNextUrlProperty = (prop) => {
		switch (prop) {
			case "search":
			case "searchParams":
			case "url":
			case "href":
			case "toJSON":
			case "toString":
			case "origin": return true;
			default: return false;
		}
	};
	const hasI18nDomains = (options.i18n?.domains?.length ?? 0) > 0;
	const isHostDerivedNextUrlProperty = (prop) => {
		switch (prop) {
			case "protocol":
			case "username":
			case "password":
			case "host":
			case "hostname":
			case "port": return true;
			case "locale":
			case "defaultLocale":
			case "domainLocale": return hasI18nDomains;
			default: return false;
		}
	};
	const wrapNextUrl = (nextUrl) => {
		return new Proxy(nextUrl, { get(target, prop) {
			if (isNextDynamicNextUrlProperty(prop) || isHostDerivedNextUrlProperty(prop)) {
				markDynamicAccess(`nextUrl.${String(prop)}`, isNextDynamicNextUrlProperty(prop));
				return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
			}
			if (prop === "clone") return () => wrapNextUrl(target.clone());
			return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
		} });
	};
	const wrapForceStaticNextUrl = (nextUrl) => {
		const emptySearchParams = new URLSearchParams();
		const staticHref = cleanStaticUrl(nextUrl.href);
		return new Proxy(nextUrl, { get(target, prop) {
			switch (prop) {
				case "search": return "";
				case "searchParams": return emptySearchParams;
				case "href": return staticHref;
				case "url": return;
				case "toJSON":
				case "toString": return () => staticHref;
				case "clone": return () => wrapForceStaticNextUrl(target.clone());
				default: return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
			}
		} });
	};
	const throwStaticGenerationError = (expression) => {
		throw new Error(options.staticGenerationErrorMessage?.(expression) ?? `Route handler with \`dynamic = "error"\` used ${expression}.`);
	};
	const wrapRequireStaticNextUrl = (nextUrl) => {
		let staticNextUrl = null;
		return new Proxy(nextUrl, { get(target, prop) {
			if (isNextDynamicNextUrlProperty(prop)) return throwStaticGenerationError(`nextUrl.${String(prop)}`);
			if (isHostDerivedNextUrlProperty(prop)) {
				if (staticNextUrl === null) {
					staticNextUrl = target.clone();
					staticNextUrl.href = cleanStaticUrl(target.href);
				}
				return Reflect.get(staticNextUrl, prop, staticNextUrl);
			}
			if (prop === "clone") return () => wrapRequireStaticNextUrl(target.clone());
			return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
		} });
	};
	const wrapRequest = (rawInput) => {
		let input = rawInput;
		if (options.basePath) {
			const inputUrl = new URL(rawInput.url);
			const prefixedPathname = addBasePathToPathname(inputUrl.pathname, options.basePath);
			if (prefixedPathname !== inputUrl.pathname) {
				inputUrl.pathname = prefixedPathname;
				input = cloneRequestWithUrl(rawInput, inputUrl.toString());
			}
		}
		const requestHeaders = options.middlewareHeaders ? buildRequestHeadersFromMiddlewareResponse(input.headers, options.middlewareHeaders) : null;
		const requestWithOverrides = requestHeaders ? cloneRequestWithHeaders(input, requestHeaders) : input;
		const sourceCfDescriptor = Reflect.getOwnPropertyDescriptor(requestWithOverrides, "cf");
		const sourceCfAccessor = sourceCfDescriptor?.get;
		const sourceCfMetadata = sourceCfAccessor ? void 0 : Reflect.get(requestWithOverrides, "cf", requestWithOverrides);
		const signal = options.signal ? followHostSignal(options.signal) : void 0;
		const nextRequest = requestMode === "force-static" ? createForceStaticNextRequest(requestWithOverrides, nextConfig, signal) : requestWithOverrides instanceof NextRequest && sourceCfDescriptor?.configurable !== false && !signal ? requestWithOverrides : new NextRequest(requestWithOverrides, {
			nextConfig: nextConfig ?? void 0,
			signal
		});
		if (options.signal) retainWhileSignalLives(options.signal, nextRequest);
		const rawCfMetadata = sourceCfAccessor ? void 0 : sourceCfMetadata === void 0 ? Reflect.get(nextRequest, "cf", nextRequest) : sourceCfMetadata;
		const hasCfMetadata = sourceCfAccessor !== void 0 || rawCfMetadata !== void 0;
		const originalCfDescriptor = sourceCfDescriptor ?? Reflect.getOwnPropertyDescriptor(nextRequest, "cf");
		const accessCf = (read, forceStaticValue) => {
			if (requestMode === "force-static") return forceStaticValue;
			if (requestMode === "error") return throwStaticGenerationError("request.cf");
			markDynamicAccess("request.cf", false);
			return read();
		};
		const controlledCfGetter = () => accessCf(sourceCfAccessor ? () => Reflect.apply(sourceCfAccessor, requestWithOverrides, []) : () => rawCfMetadata, void 0);
		if (hasCfMetadata) {
			if (requestMode === "force-static") Object.defineProperty(nextRequest, "cf", {
				configurable: true,
				enumerable: originalCfDescriptor?.enumerable ?? false,
				get: controlledCfGetter
			});
			else if (originalCfDescriptor?.configurable !== false) Object.defineProperty(nextRequest, "cf", {
				configurable: true,
				enumerable: originalCfDescriptor?.enumerable ?? false,
				get: controlledCfGetter
			});
		}
		const cloneTrackedRequest = () => {
			const cloned = nextRequest.clone();
			if (hasCfMetadata) Object.defineProperty(cloned, "cf", sourceCfDescriptor ?? {
				value: rawCfMetadata,
				enumerable: originalCfDescriptor?.enumerable ?? false,
				configurable: true
			});
			return wrapRequest(cloned);
		};
		let proxiedNextUrl = null;
		let forceStaticNextUrl = null;
		let requireStaticNextUrl = null;
		let forceStaticHeaders = null;
		let forceStaticCookies = null;
		let proxiedRequest;
		const builtInProperties = /* @__PURE__ */ new Map();
		const shadowedBuiltInProperties = /* @__PURE__ */ new Set();
		for (const property of BUILT_IN_REQUEST_PROPERTIES) {
			const descriptor = getResolvedPropertyDescriptor(nextRequest, property.key);
			const isBuiltIn = property.instanceOnly ? Reflect.getOwnPropertyDescriptor(nextRequest, property.key) !== void 0 : descriptor !== void 0 && hasSamePropertyImplementation(descriptor, property.descriptor);
			if (descriptor !== void 0 && isBuiltIn) builtInProperties.set(property.key, descriptor);
			else if (descriptor !== void 0) shadowedBuiltInProperties.add(property.key);
		}
		const getTrackedRequestProperty = (target, prop, receiver) => {
			const originalProperty = builtInProperties.get(prop);
			const currentProperty = getResolvedPropertyDescriptor(target, prop);
			if (!(shadowedBuiltInProperties.has(prop) || originalProperty !== void 0 && currentProperty !== void 0 && !hasSamePropertyImplementation(currentProperty, originalProperty))) return getRequestProperty(target, prop, receiver, builtInProperties);
			accessCf(() => void 0, void 0);
			const value = Reflect.get(target, prop, target);
			if (typeof value !== "function") return Object.is(value, target) ? receiver : value;
			return (...args) => {
				const result = Reflect.apply(value, target, args);
				return Object.is(result, target) ? receiver : result;
			};
		};
		proxiedRequest = new Proxy(nextRequest, {
			get(target, prop, receiver) {
				if (prop === "cf") return Reflect.getOwnPropertyDescriptor(target, prop)?.get === controlledCfGetter ? Reflect.get(target, prop, target) : accessCf(() => Reflect.get(target, prop, receiver), void 0);
				if (requestMode === "force-static") switch (prop) {
					case "nextUrl":
						forceStaticNextUrl ??= wrapForceStaticNextUrl(target.nextUrl);
						return forceStaticNextUrl;
					case "headers":
						forceStaticHeaders ??= sealRequestHeaders(new Headers());
						return forceStaticHeaders;
					case "cookies":
						forceStaticCookies ??= sealRequestCookies(new RequestCookies(new Headers()));
						return forceStaticCookies;
					case "url": return cleanStaticUrl(target.nextUrl.href);
					case "ip":
					case "geo": return;
					case "body": return null;
					case "arrayBuffer": return readEmptyBodyAsArrayBuffer;
					case "blob": return readEmptyBodyAsBlob;
					case "bytes": return readEmptyBodyAsBytes;
					case "formData": return readEmptyBodyAsFormData;
					case "json": return readEmptyBodyAsJson;
					case "text": return readEmptyBodyAsText;
					case "clone": return cloneTrackedRequest;
					default: return getTrackedRequestProperty(target, prop, receiver);
				}
				if (requestMode === "error") switch (prop) {
					case "nextUrl":
						requireStaticNextUrl ??= wrapRequireStaticNextUrl(target.nextUrl);
						return requireStaticNextUrl;
					case "headers":
					case "cookies":
					case "url":
					case "ip":
					case "geo":
					case "body":
					case "blob":
					case "bytes":
					case "json":
					case "text":
					case "arrayBuffer":
					case "formData": return throwStaticGenerationError(`request.${String(prop)}`);
					case "clone": return cloneTrackedRequest;
					default: return getTrackedRequestProperty(target, prop, receiver);
				}
				switch (prop) {
					case "nextUrl":
						proxiedNextUrl ??= wrapNextUrl(target.nextUrl);
						return proxiedNextUrl;
					case "headers":
					case "cookies":
					case "url":
					case "body":
					case "blob":
					case "json":
					case "text":
					case "arrayBuffer":
					case "formData":
						markDynamicAccess(`request.${String(prop)}`, true);
						return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
					case "ip":
					case "geo":
					case "bytes":
						markDynamicAccess(`request.${String(prop)}`, false);
						return bindMethodIfNeeded(Reflect.get(target, prop, target), target);
					case "clone": return cloneTrackedRequest;
					default: return getTrackedRequestProperty(target, prop, receiver);
				}
			},
			defineProperty(target, prop, descriptor) {
				if (prop === "cf" && requestMode === "force-static") return false;
				const currentDescriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				if (prop === "cf" && currentDescriptor?.get === controlledCfGetter) {
					accessCf(() => void 0, void 0);
					Object.defineProperty(target, "cf", {
						configurable: true,
						enumerable: currentDescriptor.enumerable,
						value: rawCfMetadata,
						writable: false
					});
				}
				return Reflect.defineProperty(target, prop, descriptor);
			},
			getOwnPropertyDescriptor(target, prop) {
				if (prop !== "cf") return Reflect.getOwnPropertyDescriptor(target, prop);
				const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				if (requestMode === "force-static" && descriptor?.configurable === false) return descriptor;
				return accessCf(() => descriptor?.get === controlledCfGetter && descriptor.configurable ? {
					configurable: true,
					enumerable: descriptor.enumerable,
					value: rawCfMetadata,
					writable: false
				} : descriptor, void 0);
			},
			has(target, prop) {
				if (prop !== "cf") return Reflect.has(target, prop);
				const hasCf = Reflect.has(target, prop);
				const ownDescriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				if (requestMode === "force-static" && ownDescriptor !== void 0 && (ownDescriptor.configurable === false || !Reflect.isExtensible(target))) return true;
				return accessCf(() => hasCf, false);
			},
			ownKeys(target) {
				const keys = Reflect.ownKeys(target);
				if (requestMode === "force-static" && (!Reflect.isExtensible(target) || Reflect.getOwnPropertyDescriptor(target, "cf")?.configurable === false)) return keys;
				return accessCf(() => keys, keys.filter((key) => key !== "cf"));
			},
			preventExtensions(target) {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, "cf");
				if (descriptor?.get === controlledCfGetter) {
					if (requestMode === "force-static") {
						if (!Reflect.deleteProperty(target, "cf")) return false;
					} else {
						accessCf(() => void 0, void 0);
						Object.defineProperty(target, "cf", {
							configurable: true,
							enumerable: descriptor.enumerable,
							value: rawCfMetadata,
							writable: false
						});
					}
				}
				return Reflect.preventExtensions(target);
			}
		});
		return proxiedRequest;
	};
	return {
		request: wrapRequest(request),
		didAccessDynamicRequest() {
			return didAccessDynamicRequest;
		}
	};
}
//#endregion
export { buildRouteHandlerAllowHeader, collectRouteHandlerMethods, createTrackedAppRouteRequest, isKnownDynamicAppRoute, isValidHTTPMethod, markKnownDynamicAppRoute };
