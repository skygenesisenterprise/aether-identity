import "./headers.js";
import { notFoundResponse } from "./http-error-responses.js";
import { runInWorkStoreScope, runOutsideWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { callAppPrerenderStaticParams } from "./app-prerender-static-params.js";
//#region src/server/app-prerender-endpoints.ts
const JSON_HEADERS = {
	"cache-control": "no-store",
	"content-type": "application/json"
};
const NO_STORE_HEADERS = { "cache-control": "no-store" };
async function handleAppPrerenderEndpoint(request, options) {
	if (options.pathname === "/__vinext/prerender/static-params") return handleStaticParamsEndpoint(request, options);
	if (options.pathname === "/__vinext/prerender/pages-static-paths") {
		if (!options.loadPagesRoutes) return null;
		return handlePagesStaticPathsEndpoint(request, options);
	}
	if (options.pathname === "/__vinext/prerender/metadata-routes") {
		if (!options.getMetadataRoutePaths) return null;
		return handleMetadataRoutesEndpoint(options);
	}
	return null;
}
async function handleMetadataRoutesEndpoint(options) {
	if (!isEnabled(options)) return notFoundResponse({ headers: NO_STORE_HEADERS });
	try {
		return jsonResponse(await options.getMetadataRoutePaths?.());
	} catch (error) {
		return jsonResponse({ error: String(error) }, 500);
	}
}
async function handleStaticParamsEndpoint(request, options) {
	if (!isEnabled(options)) return notFoundResponse({ headers: NO_STORE_HEADERS });
	const url = new URL(request.url);
	const pattern = url.searchParams.get("pattern");
	if (!pattern) return new Response("missing pattern", {
		headers: NO_STORE_HEADERS,
		status: 400
	});
	const generateStaticParams = options.staticParamsMap[pattern];
	if (typeof generateStaticParams !== "function") return jsonNullResponse();
	try {
		const params = parseParentParams(url.searchParams.get("parentParams"));
		const result = await runInWorkStoreScope(() => callAppPrerenderStaticParams({
			fn: generateStaticParams,
			params,
			pattern,
			rejectEmptyResults: url.searchParams.get("rejectEmptyResults") === "1",
			rootParamNamesByPattern: options.rootParamNamesByPattern ?? {}
		}));
		if (result === null) return jsonNullResponse();
		return jsonResponse(result);
	} catch (error) {
		return jsonResponse({ error: String(error) }, 500);
	}
}
async function handlePagesStaticPathsEndpoint(request, options) {
	if (!isEnabled(options)) return notFoundResponse({ headers: NO_STORE_HEADERS });
	const url = new URL(request.url);
	const pattern = url.searchParams.get("pattern");
	if (!pattern) return new Response("missing pattern", {
		headers: NO_STORE_HEADERS,
		status: 400
	});
	try {
		const getStaticPaths = findPageRoute(await options.loadPagesRoutes?.(), pattern)?.module?.getStaticPaths;
		if (typeof getStaticPaths !== "function") return jsonNullResponse();
		const locales = parseLocales(url.searchParams.get("locales"));
		const defaultLocale = url.searchParams.get("defaultLocale") ?? "";
		return jsonResponse(await runOutsideWorkStoreScope(() => getStaticPaths({
			locales,
			defaultLocale
		})));
	} catch (error) {
		return jsonResponse({ error: String(error) }, 500);
	}
}
function isEnabled(options) {
	return options.isPrerenderEnabled?.() ?? false;
}
function jsonResponse(body, status = 200) {
	return new Response(JSON.stringify(body), {
		headers: JSON_HEADERS,
		status
	});
}
function jsonNullResponse() {
	return new Response(null, {
		headers: NO_STORE_HEADERS,
		status: 204
	});
}
function parseParentParams(raw) {
	if (!raw) return {};
	const value = JSON.parse(raw);
	if (!isPlainObject(value)) return {};
	const params = {};
	for (const [key, paramValue] of Object.entries(value)) if (typeof paramValue === "string" || paramValue === void 0 || isStringArray(paramValue)) params[key] = paramValue;
	return params;
}
function parseLocales(raw) {
	if (!raw) return [];
	const value = JSON.parse(raw);
	if (!Array.isArray(value)) return [];
	return value.filter((locale) => typeof locale === "string");
}
function findPageRoute(value, pattern) {
	if (!Array.isArray(value)) return void 0;
	for (const route of value) if (isPageRoute(route) && route.pattern === pattern) return route;
}
function isPageRoute(value) {
	if (!isPlainObject(value) || typeof value.pattern !== "string") return false;
	if (value.module === void 0) return true;
	if (!isPlainObject(value.module)) return false;
	return value.module.getStaticPaths === void 0 || typeof value.module.getStaticPaths === "function";
}
function isPlainObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isStringArray(value) {
	return Array.isArray(value) && value.every((item) => typeof item === "string");
}
//#endregion
export { handleAppPrerenderEndpoint };
