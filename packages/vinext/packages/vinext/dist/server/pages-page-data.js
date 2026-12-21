import { isUnknownRecord } from "../utils/record.js";
import { isBotUserAgent } from "../utils/html-limited-bots.js";
import { NEXTJS_CACHE_HEADER, NEXTJS_DEPLOYMENT_ID_HEADER, VINEXT_PRERENDER_RENDER_ERROR_HEADER } from "./headers.js";
import { normalizePathnameForRouteMatch } from "../routing/utils.js";
import { isDangerousScheme } from "../shims/url-safety.js";
import { extractLocaleFromUrl } from "./pages-i18n.js";
import { buildNextDataPropsJsonResponse } from "./pages-data-route.js";
import { recordRouteCacheability } from "../shims/cacheability-classification.js";
import { NEVER_CACHE_CONTROL, applyCdnResponseHeaders } from "./cache-control.js";
import { buildMissIsrCacheControl, decideIsr } from "./isr-decision.js";
import { isrCacheControl } from "./isr-cache.js";
import { normalizeStaticPathname } from "../routing/route-pattern.js";
import { buildCacheStateHeaders } from "./cache-headers.js";
import { pagesPathCacheTag } from "./pages-cache-tag.js";
import { isPageNotModified } from "./http-conditional.js";
import { applyPagesPrerenderRevalidateHeader, generatePagesETag, isPagesStreamingBot, rendersPagesNotModified } from "./pages-page-response.js";
import { createPagesGetInitialPropsRouter, hasPagesGetInitialProps, isResponseSent, loadPagesGetInitialProps } from "./pages-get-initial-props.js";
import { isSerializableProps } from "./pages-serializable-props.js";
import { tracePagesData, tracePagesDocument } from "./pages-execution-tracing.js";
//#region src/server/pages-page-data.ts
const ALLOWED_PAGES_REDIRECT_STATUS_CODES = /* @__PURE__ */ new Set([
	301,
	302,
	303,
	307,
	308
]);
/** Headers that are part of a cached Pages representation, never request state. */
function isCachedPagesRepresentationHeader(name) {
	const lowerName = name.toLowerCase();
	return lowerName === "location" || lowerName === "content-type";
}
function assertPages404DoesNotReturnNotFound(routePattern, result) {
	if (routePattern === "/404" && result?.notFound) throw new Error("The /404 page can not return notFound in \"getStaticProps\", please remove it to continue!");
}
/**
* Next.js preserves an omitted/false Pages `revalidate` result as an indefinite
* cache lifetime. The one-year sentinel is only an HTTP Cache-Control detail;
* storing it as a revalidation deadline would incorrectly regenerate static
* pages after one year.
*
* Next.js source:
* - packages/next/src/server/render.tsx (`metadata.cacheControl`)
* - packages/next/src/server/route-modules/pages/pages-handler.ts
*/
/**
* Next.js renders a shared getStaticProps status page (/404, /500) for its own
* pathname, never for the request that reached it. Only the original
* request's trailing slash carries over under `trailingSlash`, read before
* rewrites and locale stripping.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/route-modules/pages/pages-handler.ts
*/
function resolvePagesStatusPageRenderPath(statusPathname, trailingSlash, requestPathname) {
	return trailingSlash && requestPathname.endsWith("/") ? statusPathname + "/" : statusPathname;
}
function resolvePagesRevalidateSeconds(result, routeUrl = "") {
	const revalidate = result.revalidate;
	if (revalidate === true) return 1;
	if (typeof revalidate === "number") {
		if (!Number.isInteger(revalidate)) throw new Error(`A page's revalidate option must be seconds expressed as a natural number for ${routeUrl}. Mixed numbers, such as '${revalidate}', cannot be used.`);
		if (revalidate <= 0) throw new Error(`A page's revalidate option can not be less than or equal to zero for ${routeUrl}.`);
		return revalidate;
	}
	if (revalidate === false || revalidate === void 0) return false;
	throw new Error(`A page's revalidate option must be seconds expressed as a natural number. Mixed numbers and strings cannot be used. Received '${JSON.stringify(revalidate)}' for ${routeUrl}`);
}
function resolvePagesExpireSeconds(result, configuredExpireSeconds) {
	return result.revalidate === false || result.revalidate === void 0 ? void 0 : configuredExpireSeconds;
}
/**
* Merge gSP/gSSP data into the custom App's raw pageProps value.
*
* Next.js deliberately uses Object.assign rather than object spread, so
* enumerable keys from arrays and primitive wrapper objects are retained.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/render.tsx
*/
function mergePagesDataProps(appPageProps, dataProps) {
	return Object.assign({}, appPageProps, dataProps);
}
function buildPagesDataNotFoundResponse(deploymentId) {
	const headers = { "Content-Type": "application/json" };
	if (deploymentId) headers[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
	return new Response("{\"notFound\":true}", {
		status: 404,
		headers
	});
}
function buildPagesNotFoundResult(options, revalidateSeconds, cacheState, expireSeconds, responseHeaders) {
	if (options.isDataReq) return {
		kind: "response",
		response: mergePagesNotFoundSourceHeaders(buildPagesDataNotFoundResponse(options.deploymentId), responseHeaders)
	};
	return {
		kind: "notFound",
		revalidateSeconds,
		expireSeconds,
		cacheState,
		responseHeaders
	};
}
/**
* Write a Pages res header the way Node sends it: an array sends one header
* line per item, so `[]` sends none.
*/
function setPagesResponseHeader(headers, name, value) {
	headers.delete(name);
	if (!Array.isArray(value)) {
		headers.set(name, String(value));
		return;
	}
	for (const item of value) headers.append(name, String(item));
}
function mergePagesNotFoundSourceHeaders(response, sourceHeaders) {
	if (!sourceHeaders) return response;
	const headers = new Headers(response.headers);
	for (const [name, value] of Object.entries(sourceHeaders)) setPagesResponseHeader(headers, name, value);
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
function applyPagesTerminalMissHeaders(response, revalidateSeconds, isrCachePathname, expireSeconds) {
	recordRouteCacheability({
		cacheable: revalidateSeconds !== 0,
		cacheControl: buildMissIsrCacheControl(revalidateSeconds, expireSeconds)
	});
	applyCdnResponseHeaders(response.headers, {
		cacheControl: buildMissIsrCacheControl(revalidateSeconds, expireSeconds),
		tags: [pagesPathCacheTag(isrCachePathname)]
	});
	for (const [name, value] of Object.entries(buildCacheStateHeaders("MISS"))) response.headers.set(name, value);
	applyPagesPrerenderRevalidateHeader(response.headers, revalidateSeconds);
	return response;
}
function applyCachedPagesRepresentationHeaders(response, cacheState, entry, options) {
	const { cacheControl } = decideIsr({
		cacheState,
		kind: "pages",
		revalidateSeconds: entry.cacheControl?.revalidate ?? 60,
		expireSeconds: entry.cacheControl?.expire === void 0 ? void 0 : options.expireSeconds,
		cacheControlMeta: entry.cacheControl
	});
	recordRouteCacheability({
		cacheable: true,
		cacheControl
	});
	applyCdnResponseHeaders(response.headers, { cacheControl });
	for (const [name, value] of Object.entries(buildCacheStateHeaders(cacheState))) response.headers.set(name, value);
	return response;
}
function buildCachedPagesNotFoundResult(options, entry, cacheState) {
	const result = buildPagesNotFoundResult(options, entry.cacheControl?.revalidate ?? 60, cacheState, entry.cacheControl?.expire);
	if (result.kind === "response") return finalizeCachedPagesResponse(applyCachedPagesRepresentationHeaders(result.response, cacheState, entry, options), options);
	return result;
}
function resolvePagesRedirectStatus(redirect) {
	return redirect.statusCode != null ? redirect.statusCode : redirect.permanent ? 308 : 307;
}
/** Validate and normalize the redirect metadata returned by gSP/gSSP. */
function resolvePagesRedirect(redirect, options) {
	const errors = [];
	const hasPermanent = redirect.permanent !== void 0;
	const hasStatusCode = redirect.statusCode !== void 0;
	if (hasPermanent && hasStatusCode) errors.push("`permanent` and `statusCode` can not both be provided");
	else if (hasPermanent && typeof redirect.permanent !== "boolean") errors.push("`permanent` must be `true` or `false`");
	else if (hasStatusCode && !ALLOWED_PAGES_REDIRECT_STATUS_CODES.has(redirect.statusCode)) errors.push(`\`statusCode\` must undefined or one of ${[...ALLOWED_PAGES_REDIRECT_STATUS_CODES].join(", ")}`);
	if (typeof redirect.destination !== "string") errors.push(`\`destination\` should be string but received ${typeof redirect.destination}`);
	if (redirect.basePath !== void 0 && typeof redirect.basePath !== "boolean") errors.push(`\`basePath\` should be undefined or a false, received ${typeof redirect.basePath}`);
	if (errors.length > 0) throw new Error(`Invalid redirect object returned from ${options.method} for ${options.routeUrl}\n${errors.join(" and ")}\nSee more info here: https://nextjs.org/docs/messages/invalid-redirect-gssp`);
	return {
		destination: options.sanitizeDestination(redirect.destination),
		statusCode: resolvePagesRedirectStatus(redirect),
		...redirect.basePath === void 0 ? {} : { basePath: redirect.basePath }
	};
}
function resolvePagesRedirectLocation(redirect, configuredBasePath = "") {
	let destination = redirect.destination;
	if (configuredBasePath && redirect.basePath !== false && redirect.destination.startsWith("/")) destination = `${configuredBasePath}${redirect.destination}`;
	if (!destination.startsWith("/")) return destination;
	const urlParts = destination.split("?");
	return urlParts[0].replace(/\\/g, "/").replace(/\/\/+/g, "/") + (urlParts[1] ? `?${urlParts.slice(1).join("?")}` : "");
}
function buildPagesRedirectProps(redirect, props) {
	return {
		...props,
		pageProps: {
			...isUnknownRecord(props.pageProps) ? props.pageProps : {},
			__N_REDIRECT: redirect.destination,
			__N_REDIRECT_STATUS: redirect.statusCode,
			...redirect.basePath === void 0 ? {} : { __N_REDIRECT_BASE_PATH: redirect.basePath }
		}
	};
}
function normalizePagesRenderProps(props) {
	if (!("pageProps" in props)) return { pageProps: props };
	return {
		...props,
		pageProps: props.pageProps
	};
}
/**
* Load `_app.getInitialProps` and return the normalized render props and the
* extracted `pageProps`. This is shared between the foreground render path and
* the stale-while-revalidate background regeneration path so both produce the
* same full props envelope (app-level props plus the page's `pageProps`).
*
* `getSharedReqRes` lets callers share the same mock req/res with other
* data-fetching steps (e.g. `getServerSideProps`) when they run in the same
* request context.
*/
async function loadPagesAppInitialRenderProps(options, getSharedReqRes) {
	let pageProps = {};
	let renderProps = { pageProps };
	if (!hasPagesGetInitialProps(options.AppComponent)) return {
		kind: "props",
		pageProps,
		renderProps
	};
	const { req, res, responsePromise } = getSharedReqRes();
	const initialProps = await loadPagesGetInitialProps(options.AppComponent, {
		AppTree: options.createAppTree ?? options.createPageElement,
		Component: options.pageModule.default,
		router: options.router ?? createPagesGetInitialPropsRouter(options.routePattern, options.query, options.asPath ?? options.routeUrl),
		ctx: {
			req,
			res,
			err: options.err,
			pathname: options.routePattern,
			query: options.query,
			asPath: options.asPath ?? options.routeUrl,
			locale: options.i18n.locale,
			locales: options.i18n.locales,
			defaultLocale: options.i18n.defaultLocale
		}
	});
	if (isResponseSent(res) && typeof options.pageModule.getStaticProps !== "function") return {
		kind: "response",
		response: responsePromise
	};
	if (initialProps) {
		renderProps = initialProps;
		pageProps = isUnknownRecord(initialProps.pageProps) ? initialProps.pageProps : {};
	}
	return {
		kind: "props",
		pageProps,
		renderProps
	};
}
/**
* Marks a plain 500 for a page that could not render, so the prerenderer can
* tell it apart from the custom `/500` page answering with its own status.
*/
function markPagesPrerenderRenderError(headers) {
	if (typeof process !== "undefined" && process.env && process.env.VINEXT_PRERENDER === "1") headers.set(VINEXT_PRERENDER_RENDER_ERROR_HEADER, "1");
}
/**
* Build the response for a `getServerSideProps` / `getStaticProps`
* `{ redirect }` result.
*
* For an HTML page request we emit a real HTTP redirect (`Location` header) so
* a hard navigation lands on the destination.
*
* For a `/_next/data/<buildId>/<page>.json` request (a client-side navigation)
* we must NOT emit an HTTP redirect: the client's `fetch()` would transparently
* follow it to the destination's HTML, which is not a valid data envelope and
* would force a hard reload (and console error noise). Instead we mirror
* Next.js and return a 200 JSON envelope carrying `__N_REDIRECT` /
* `__N_REDIRECT_STATUS` inside `pageProps`. The client router detects these
* markers and performs a fresh client navigation to the destination, which
* supersedes (cancels) the in-flight navigation.
*
* Ported from Next.js: `packages/next/src/server/render.tsx` — the
* `__N_REDIRECT` / `__N_REDIRECT_STATUS` props assignment for gSSP/gSP
* redirects (search `__N_REDIRECT`), consumed in
* `packages/next/src/shared/lib/router/router.ts` (`pageProps.__N_REDIRECT`).
*/
function buildPagesRedirectResponse(redirect, options, props = { pageProps: {} }, method = "getStaticProps", responseHeaders) {
	const resolved = resolvePagesRedirect(redirect, {
		method,
		routeUrl: options.routeUrl,
		sanitizeDestination: options.sanitizeDestination
	});
	const redirectProps = buildPagesRedirectProps(resolved, props);
	if (isDangerousScheme(resolved.destination)) {
		const headers = new Headers(responseHeaders);
		headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
		headers.set("Content-Type", "text/plain; charset=utf-8");
		if (options.deploymentId) headers.set(NEXTJS_DEPLOYMENT_ID_HEADER, options.deploymentId);
		markPagesPrerenderRenderError(headers);
		return new Response("Invalid redirect destination", {
			status: 500,
			headers
		});
	}
	if (options.isDataReq) {
		const headers = new Headers(responseHeaders);
		if (options.deploymentId) headers.set(NEXTJS_DEPLOYMENT_ID_HEADER, options.deploymentId);
		return buildNextDataPropsJsonResponse(redirectProps, options.safeJsonStringify, { headers });
	}
	const location = resolvePagesRedirectLocation(resolved, options.basePath);
	const headers = new Headers(responseHeaders);
	headers.set("Location", location);
	if (resolved.statusCode === 308) headers.set("Refresh", `0;url=${location}`);
	if (options.isBuildTimePrerendering) headers.set("Content-Type", "application/json");
	return new Response(options.isBuildTimePrerendering ? options.safeJsonStringify(redirectProps) : location, {
		status: resolved.statusCode,
		headers
	});
}
/**
* Next.js pages-handler.ts gives a getServerSideProps result `revalidate: 0`,
* so its redirect and notFound exits are answered private/no-store unless the
* handler set its own Cache-Control. Like Next's `!res.getHeader(...)`, this
* reads the raw value, so `""` and `0` count as unset.
*/
function applyPagesGsspCacheControlDefault(headers, res) {
	if (!res.getHeaders()["cache-control"]) headers.set("Cache-Control", NEVER_CACHE_CONTROL);
}
function getPagesGsspResponseHeaders(res) {
	const headers = new Headers();
	for (const [name, value] of Object.entries(res.getHeaders())) if (Array.isArray(value)) for (const item of value) headers.append(name, item);
	else headers.set(name, String(value));
	return headers;
}
function buildCachedPagesRedirectResponse(cached, options) {
	const props = normalizePagesRenderProps(cached.props);
	const pageProps = isUnknownRecord(props.pageProps) ? props.pageProps : {};
	const destination = pageProps.__N_REDIRECT;
	const statusCode = pageProps.__N_REDIRECT_STATUS;
	const redirectBasePath = pageProps.__N_REDIRECT_BASE_PATH;
	if (typeof destination !== "string") throw new Error("Invalid cached Pages redirect: missing __N_REDIRECT");
	return buildPagesRedirectResponse({
		destination,
		...typeof statusCode === "number" ? { statusCode } : {},
		...redirectBasePath === void 0 ? {} : { basePath: redirectBasePath }
	}, options, props);
}
function getCachedPagesRedirect(cached) {
	if (cached?.kind === "REDIRECT") return cached;
	if (cached?.kind !== "PAGES") return null;
	const locationHeader = cached.headers ? Object.entries(cached.headers).find(([name]) => name.toLowerCase() === "location")?.[1] : void 0;
	const destination = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
	if (typeof destination !== "string" || typeof cached.status !== "number" || !ALLOWED_PAGES_REDIRECT_STATUS_CODES.has(cached.status)) return null;
	const props = normalizePagesRenderProps(cached.pageData);
	return {
		kind: "REDIRECT",
		props: buildPagesRedirectProps({
			destination,
			statusCode: cached.status,
			basePath: false
		}, props)
	};
}
function getPagesRouteParams(routePattern) {
	return routePattern.split("/").map((segment) => {
		const optionalCatchAll = segment.match(/^\[\[\.\.\.(.+)\]\]$/);
		if (optionalCatchAll) return {
			key: optionalCatchAll[1],
			repeat: true,
			optional: true
		};
		const requiredCatchAll = segment.match(/^\[\.\.\.(.+)\]$/);
		if (requiredCatchAll) return {
			key: requiredCatchAll[1],
			repeat: true,
			optional: false
		};
		const dynamic = segment.match(/^\[(.+)\]$/);
		if (dynamic) return {
			key: dynamic[1],
			repeat: false,
			optional: false
		};
		return null;
	}).filter((param) => param !== null);
}
function matchesPagesStaticPath(pathEntry, params, routeParams, routeUrl, i18n) {
	if (i18n?.locales && i18n.defaultLocale) {
		let entryLocale = i18n.defaultLocale;
		if (typeof pathEntry === "string") {
			const localized = extractLocaleFromUrl(pathEntry, {
				locales: i18n.locales,
				defaultLocale: i18n.defaultLocale
			});
			pathEntry = localized.url;
			entryLocale = localized.locale;
		} else entryLocale = pathEntry.locale ?? entryLocale;
		if (entryLocale !== (i18n.locale ?? i18n.defaultLocale)) return false;
	}
	if (typeof pathEntry === "string") return normalizePathnameForRouteMatch(normalizeStaticPathname(pathEntry)) === normalizePathnameForRouteMatch(normalizeStaticPathname(routeUrl));
	const entryParams = pathEntry.params;
	if (entryParams === void 0 || entryParams === null) return false;
	return routeParams.every(({ key, repeat, optional }) => {
		if (!Object.hasOwn(entryParams, key)) return false;
		let value = entryParams[key];
		if (optional && (value === null || value === void 0 || value === false)) value = [];
		if (repeat) {
			if (!Array.isArray(value) || !optional && value.length === 0) return false;
		} else if (typeof value !== "string") return false;
		const actual = params[key];
		if (Array.isArray(value)) {
			if (optional && value.length === 0 && actual === void 0) return true;
			return Array.isArray(actual) && value.length === actual.length && actual.every((part, index) => part === value[index]);
		}
		return String(value) === String(actual);
	});
}
function buildPagesCacheResponse(html, cacheState, fontLinkHeader, revalidateSeconds, expireSeconds, cacheControl, status, cachedHeaders) {
	const { cacheControl: cacheControlHeader } = decideIsr({
		cacheState,
		kind: "pages",
		revalidateSeconds: revalidateSeconds ?? 60,
		expireSeconds: cacheControl?.expire === void 0 ? void 0 : expireSeconds,
		cacheControlMeta: cacheControl
	});
	const headers = new Headers({
		"Content-Type": "text/html; charset=utf-8",
		...buildCacheStateHeaders(cacheState)
	});
	recordRouteCacheability({
		cacheable: true,
		cacheControl: cacheControlHeader
	});
	applyCdnResponseHeaders(headers, { cacheControl: cacheControlHeader });
	if (fontLinkHeader) headers.set("Link", fontLinkHeader);
	if (cachedHeaders) for (const [name, value] of Object.entries(cachedHeaders)) {
		if (!isCachedPagesRepresentationHeader(name.toLowerCase())) continue;
		if (Array.isArray(value)) {
			headers.delete(name);
			for (const item of value) headers.append(name, item);
		} else headers.set(name, value);
	}
	return new Response(html, {
		status: status ?? 200,
		headers
	});
}
/** Merge source headers before the cached HTML's bot ETag and freshness check. */
function finalizeCachedPagesResponse(response, options, html) {
	response = mergePagesNotFoundSourceHeaders(response, options.notFoundSourceHeaders);
	if (html !== void 0 && options.userAgent && isPagesStreamingBot(options.userAgent)) {
		const etag = generatePagesETag(html);
		response.headers.set("ETag", etag);
		if (isPageNotModified({
			cacheControl: options.requestCacheControl,
			ifModifiedSince: options.ifModifiedSince,
			ifNoneMatch: options.ifNoneMatch
		}, etag) && rendersPagesNotModified(response.status)) response = new Response(null, {
			status: 304,
			headers: response.headers
		});
	}
	return {
		kind: "response",
		response
	};
}
async function resolvePagesPageData(options) {
	const userFacingParams = options.route.isDynamic ? options.params : null;
	const sendsPagePropsJson = options.isDataReq === true && options.routePattern !== "/500";
	let isFallback = false;
	let shouldPersistFallbackData = false;
	let previousCacheEntry;
	const previewData = options.isOnDemandRevalidate ? false : options.previewData ?? false;
	if (options.hasPrerenderedPages && options.nextData?.autoExport && !options.scriptNonce && !options.isOnDemandRevalidate && previewData === false) {
		const cached = await options.isrGet(options.isrCacheKey("pages", options.isrCachePathname ?? options.routeUrl.split("?")[0]));
		const value = cached?.value.value;
		if (cached && !cached.isStale && !cached.isExpired && value?.kind === "PAGES") return finalizeCachedPagesResponse(sendsPagePropsJson ? applyCachedPagesRepresentationHeaders(buildNextDataPropsJsonResponse(normalizePagesRenderProps(value.pageData), options.safeJsonStringify, options.deploymentId ? { headers: { [NEXTJS_DEPLOYMENT_ID_HEADER]: options.deploymentId } } : void 0), "HIT", cached.value, options) : buildPagesCacheResponse(value.html, "HIT", options.fontLinkHeader, void 0, options.expireSeconds, cached.value.cacheControl, options.statusCode ?? value.status, value.headers), options, sendsPagePropsJson ? void 0 : value.html);
	}
	let hasStoredEntry = options.regeneratesStoredEntry === true;
	if (options.route.isDynamic && typeof options.pageModule.getStaticProps === "function" && typeof options.pageModule.getServerSideProps !== "function" && !hasStoredEntry && !options.isOnDemandRevalidate && previewData === false) {
		previousCacheEntry = await options.isrGet(options.isrCacheKey("pages", options.isrCachePathname ?? options.routeUrl.split("?")[0]));
		const value = previousCacheEntry?.value.value;
		hasStoredEntry = !!previousCacheEntry && !previousCacheEntry.isExpired && (value === null || value?.kind === "PAGES" || value?.kind === "REDIRECT");
	}
	if (!hasStoredEntry && previewData === false && typeof options.pageModule.getStaticPaths === "function" && options.route.isDynamic) {
		const staticPathsI18n = {
			...options.i18n,
			defaultLocale: options.staticPathsDefaultLocale ?? options.i18n.defaultLocale
		};
		const pathsResult = await options.pageModule.getStaticPaths({
			locales: options.i18n.locales ?? [],
			defaultLocale: staticPathsI18n.defaultLocale ?? ""
		});
		const fallback = pathsResult?.fallback ?? false;
		const paths = pathsResult?.paths ?? [];
		const routeParams = getPagesRouteParams(options.routePattern);
		const isValidPath = paths.some((pathEntry) => matchesPagesStaticPath(pathEntry, options.params, routeParams, options.routeUrl, staticPathsI18n));
		if (fallback === false && !isValidPath) {
			if (options.isOnDemandRevalidate && !options.revalidateOnlyGenerated) return {
				kind: "response",
				response: new Response("This page could not be found", { status: 404 }),
				onDemandRevalidateSuccess: false
			};
			return buildPagesNotFoundResult(options);
		}
		const isBotRequest = !!options.userAgent && isBotUserAgent(options.userAgent, options.htmlLimitedBots);
		if (fallback === true && !isValidPath && !options.isDataReq && !isBotRequest) isFallback = true;
		shouldPersistFallbackData = fallback === true && !isValidPath && options.isDataReq === true;
	}
	if (typeof options.pageModule.getStaticProps === "function" && options.isOnDemandRevalidate && options.revalidateOnlyGenerated) {
		const pathname = options.isrCachePathname ?? options.routeUrl.split("?")[0];
		previousCacheEntry = await options.isrGet(options.isrCacheKey("pages", pathname));
		if (!previousCacheEntry) return {
			kind: "response",
			response: new Response("This page could not be found", {
				status: 404,
				headers: { [NEXTJS_CACHE_HEADER]: "REVALIDATED" }
			})
		};
	}
	let pageProps = {};
	let gsspRes = null;
	const previewContext = previewData === false ? {} : {
		draftMode: true,
		preview: true,
		previewData
	};
	let sharedReqRes = null;
	function getSharedReqRes() {
		sharedReqRes ??= options.createGsspReqRes();
		return sharedReqRes;
	}
	let renderProps = { pageProps };
	if (previewData !== false) renderProps.__N_PREVIEW = true;
	async function takeSentResponse() {
		if (options.isOnDemandRevalidate || !sharedReqRes || !isResponseSent(sharedReqRes.res)) return null;
		return {
			kind: "response",
			response: await sharedReqRes.responsePromise
		};
	}
	async function loadForegroundAppInitialRenderProps() {
		const result = await loadPagesAppInitialRenderProps(options, getSharedReqRes);
		if (result.kind === "response") return {
			kind: "response",
			response: await result.response
		};
		renderProps = result.renderProps;
		pageProps = result.pageProps;
		return null;
	}
	if (isFallback) {
		const pathname = options.isrCachePathname ?? options.routeUrl.split("?")[0];
		if ((previousCacheEntry !== void 0 ? previousCacheEntry : await options.isrGet(options.isrCacheKey("pages", pathname)))?.value.value?.kind !== "PAGES") {
			const appShortCircuit = await loadForegroundAppInitialRenderProps();
			if (appShortCircuit) return appShortCircuit;
			pageProps = {};
			renderProps = {
				...renderProps,
				pageProps
			};
			return {
				kind: "render",
				documentReqRes: sharedReqRes,
				gsspRes: null,
				isrRevalidateSeconds: null,
				pageProps,
				props: renderProps,
				isFallback: true
			};
		}
	}
	if (typeof options.pageModule.getServerSideProps === "function") {
		const shortCircuit = await loadForegroundAppInitialRenderProps();
		if (shortCircuit) return shortCircuit;
		renderProps = {
			...renderProps,
			__N_SSP: true
		};
		const { req, res, responsePromise } = getSharedReqRes();
		const result = await tracePagesData("getServerSideProps", options.routePattern, () => options.pageModule.getServerSideProps({
			params: userFacingParams,
			req,
			res,
			query: options.query,
			resolvedUrl: options.resolvedUrl ?? options.routeUrl,
			locale: options.i18n.locale,
			locales: options.i18n.locales,
			defaultLocale: options.i18n.defaultLocale,
			...previewContext
		}));
		if (isResponseSent(res)) return {
			kind: "response",
			response: await responsePromise
		};
		if (result?.props) {
			pageProps = mergePagesDataProps(renderProps.pageProps, await Promise.resolve(result.props));
			renderProps = {
				...renderProps,
				pageProps
			};
		}
		if (result?.redirect) {
			const responseHeaders = getPagesGsspResponseHeaders(res);
			applyPagesGsspCacheControlDefault(responseHeaders, res);
			return {
				kind: "response",
				response: buildPagesRedirectResponse(result.redirect, options, renderProps, "getServerSideProps", responseHeaders)
			};
		}
		if (result?.notFound) {
			const responseHeaders = res.getHeaders();
			const notFoundResult = buildPagesNotFoundResult(options, void 0, void 0, void 0, Object.keys(responseHeaders).length > 0 ? responseHeaders : void 0);
			if (notFoundResult.kind === "response") applyPagesGsspCacheControlDefault(notFoundResult.response.headers, res);
			return notFoundResult;
		}
		if (result?.props !== void 0 && options.validatePropsSerialization !== false) isSerializableProps(options.routePattern, "getServerSideProps", pageProps);
		gsspRes = res;
	}
	let isrRevalidateSeconds = null;
	let isrExpireSeconds;
	if (typeof options.pageModule.getStaticProps === "function") {
		const pathname = options.isrCachePathname ?? options.routeUrl.split("?")[0];
		const cacheKey = options.isrCacheKey("pages", pathname);
		const cached = previousCacheEntry !== void 0 ? previousCacheEntry : await options.isrGet(cacheKey);
		const cachedValue = cached?.value.value;
		const isLegacyCachedNotFound = cachedValue?.kind === "PAGES" && cachedValue.status === 404 && options.routePattern !== "/404" && options.routePattern !== "/_error";
		const cachedRedirect = getCachedPagesRedirect(cachedValue);
		const scheduleStaleRegeneration = () => {
			options.triggerBackgroundRegeneration(cacheKey, async function() {
				return options.runInFreshUnifiedContext(async () => {
					options.applyRequestContexts();
					const reqRes = (options.createRegenerationReqRes ?? options.createGsspReqRes)();
					const freshAppResult = await loadPagesAppInitialRenderProps(options, () => reqRes);
					if (freshAppResult.kind === "response") return;
					let freshPageProps = freshAppResult.pageProps;
					let freshRenderProps = freshAppResult.renderProps;
					const freshResult = await tracePagesData("getStaticProps", options.routePattern, () => options.pageModule.getStaticProps?.({
						params: userFacingParams,
						locale: options.i18n.locale,
						locales: options.i18n.locales,
						defaultLocale: options.i18n.defaultLocale,
						revalidateReason: "stale"
					}));
					if (!freshResult) return;
					assertPages404DoesNotReturnNotFound(options.routePattern, freshResult);
					const revalidateSeconds = resolvePagesRevalidateSeconds(freshResult, options.routeUrl);
					const expireSeconds = resolvePagesExpireSeconds(freshResult, options.expireSeconds);
					if (freshResult.redirect) {
						const redirect = resolvePagesRedirect(freshResult.redirect, {
							method: "getStaticProps",
							routeUrl: options.routeUrl,
							sanitizeDestination: options.sanitizeDestination
						});
						await options.isrSet(cacheKey, {
							kind: "REDIRECT",
							props: buildPagesRedirectProps(redirect, freshRenderProps)
						}, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds }) });
						return;
					}
					if (freshResult.notFound) {
						await options.isrSet(cacheKey, null, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds }) });
						return;
					}
					if (freshResult.props === void 0) return;
					const resolvedFreshProps = await Promise.resolve(freshResult.props);
					freshPageProps = mergePagesDataProps(freshRenderProps.pageProps, resolvedFreshProps);
					freshRenderProps = {
						...freshRenderProps,
						pageProps: freshPageProps
					};
					if (options.validatePropsSerialization !== false) isSerializableProps(options.routePattern, "getStaticProps", freshPageProps);
					if (cachedValue?.kind === "PAGES" && !cachedValue.generatedFromDataRequest) {
						await tracePagesDocument(options.routePattern, () => options.renderIsrDocument({
							documentReqRes: reqRes,
							expireSeconds,
							pageProps: freshPageProps,
							props: freshRenderProps,
							revalidateSeconds
						}));
						return;
					}
					await options.isrSet(cacheKey, {
						kind: "PAGES",
						html: "",
						pageData: freshRenderProps,
						generatedFromDataRequest: true,
						headers: void 0,
						status: void 0
					}, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds }) });
				});
			}, {
				routerKind: "Pages Router",
				routePath: options.routePattern,
				routeType: "render"
			});
		};
		if (!options.isOnDemandRevalidate && cached && !cached.isStale && !cached.isExpired && previewData === false) {
			if (cachedValue === null) return buildCachedPagesNotFoundResult(options, cached.value, "HIT");
			if (isLegacyCachedNotFound) return buildCachedPagesNotFoundResult(options, cached.value, "HIT");
			if (cachedRedirect) return finalizeCachedPagesResponse(applyCachedPagesRepresentationHeaders(buildCachedPagesRedirectResponse(cachedRedirect, options), "HIT", cached.value, options), options);
			if (sendsPagePropsJson && cachedValue?.kind === "PAGES") return finalizeCachedPagesResponse(applyCachedPagesRepresentationHeaders(buildNextDataPropsJsonResponse(normalizePagesRenderProps(cachedValue.pageData), options.safeJsonStringify, options.deploymentId ? { headers: { [NEXTJS_DEPLOYMENT_ID_HEADER]: options.deploymentId } } : void 0), "HIT", cached.value, options), options);
		}
		if (!options.isOnDemandRevalidate && cached?.isStale === false && !cached.isExpired && cachedValue?.kind === "PAGES" && !cachedValue.generatedFromDataRequest && cached && !cached.isStale && !options.scriptNonce && !sendsPagePropsJson && previewData === false) return finalizeCachedPagesResponse(buildPagesCacheResponse(cachedValue.html, "HIT", options.fontLinkHeader, void 0, options.expireSeconds, cached.value.cacheControl, options.statusCode ?? cachedValue.status, cachedValue.headers), options, cachedValue.html);
		if (!options.isOnDemandRevalidate && cached && cached.isStale && !cached.isExpired && !options.scriptNonce && previewData === false && (cachedValue === null || cachedRedirect !== null || isLegacyCachedNotFound || sendsPagePropsJson)) {
			scheduleStaleRegeneration();
			if (cachedValue === null) return buildCachedPagesNotFoundResult(options, cached.value, "STALE");
			if (isLegacyCachedNotFound) return buildCachedPagesNotFoundResult(options, cached.value, "STALE");
			if (cachedRedirect) return finalizeCachedPagesResponse(applyCachedPagesRepresentationHeaders(buildCachedPagesRedirectResponse(cachedRedirect, options), "STALE", cached.value, options), options);
			if (cachedValue?.kind === "PAGES") return finalizeCachedPagesResponse(applyCachedPagesRepresentationHeaders(buildNextDataPropsJsonResponse(normalizePagesRenderProps(cachedValue.pageData), options.safeJsonStringify, options.deploymentId ? { headers: { [NEXTJS_DEPLOYMENT_ID_HEADER]: options.deploymentId } } : void 0), "STALE", cached.value, options), options);
		}
		if (!options.isOnDemandRevalidate && cachedValue?.kind === "PAGES" && !cachedValue.generatedFromDataRequest && cached && cached.isStale && !cached.isExpired && !options.scriptNonce && !sendsPagePropsJson && previewData === false) {
			scheduleStaleRegeneration();
			return finalizeCachedPagesResponse(buildPagesCacheResponse(cachedValue.html, "STALE", options.fontLinkHeader, void 0, options.expireSeconds, cached.value.cacheControl, options.statusCode ?? cachedValue.status, cachedValue.headers), options, cachedValue.html);
		}
		const generatedPageData = !options.isOnDemandRevalidate && previewData === false && cached?.isStale === false && !cached.isExpired && cachedValue?.kind === "PAGES" && cachedValue.generatedFromDataRequest && isUnknownRecord(cachedValue.pageData) ? cachedValue.pageData : null;
		if (!generatedPageData) {
			const shortCircuit = await loadForegroundAppInitialRenderProps();
			if (shortCircuit) return shortCircuit;
		}
		const result = generatedPageData ? null : await tracePagesData("getStaticProps", options.routePattern, () => options.pageModule.getStaticProps({
			params: userFacingParams,
			locale: options.i18n.locale,
			locales: options.i18n.locales,
			defaultLocale: options.i18n.defaultLocale,
			...previewContext,
			revalidateReason: options.isOnDemandRevalidate ? "on-demand" : options.isBuildTimePrerendering ? "build" : "stale"
		}));
		assertPages404DoesNotReturnNotFound(options.routePattern, result);
		if (generatedPageData) {
			renderProps = normalizePagesRenderProps(generatedPageData);
			pageProps = isUnknownRecord(renderProps.pageProps) ? renderProps.pageProps : {};
		}
		if (result?.props !== void 0) {
			pageProps = mergePagesDataProps(renderProps.pageProps, await Promise.resolve(result.props));
			renderProps = {
				...renderProps,
				pageProps
			};
		}
		if (result?.redirect) {
			const response = buildPagesRedirectResponse(result.redirect, options, renderProps);
			if (previewData === false) {
				const revalidateSeconds = resolvePagesRevalidateSeconds(result, options.routeUrl);
				const expireSeconds = resolvePagesExpireSeconds(result, options.expireSeconds);
				const redirect = resolvePagesRedirect(result.redirect, {
					method: "getStaticProps",
					routeUrl: options.routeUrl,
					sanitizeDestination: options.sanitizeDestination
				});
				await options.isrSet(cacheKey, {
					kind: "REDIRECT",
					props: buildPagesRedirectProps(redirect, renderProps)
				}, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds }) });
				applyPagesTerminalMissHeaders(response, revalidateSeconds, pathname, expireSeconds);
			}
			return await takeSentResponse() ?? {
				kind: "response",
				response
			};
		}
		if (result?.notFound) {
			const revalidateSeconds = resolvePagesRevalidateSeconds(result, options.routeUrl);
			const expireSeconds = resolvePagesExpireSeconds(result, options.expireSeconds);
			if (previewData === false) await options.isrSet(cacheKey, null, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds }) });
			const notFoundResult = buildPagesNotFoundResult(options, revalidateSeconds, previewData === false ? "MISS" : void 0, expireSeconds);
			if (notFoundResult.kind === "response" && previewData === false) applyPagesTerminalMissHeaders(notFoundResult.response, revalidateSeconds, pathname, expireSeconds);
			return await takeSentResponse() ?? notFoundResult;
		}
		if (result?.props !== void 0 && options.validatePropsSerialization !== false) isSerializableProps(options.routePattern, "getStaticProps", pageProps);
		if (previewData === false && result) {
			isrRevalidateSeconds = resolvePagesRevalidateSeconds(result, options.routeUrl);
			isrExpireSeconds = resolvePagesExpireSeconds(result, options.expireSeconds);
		} else if (previewData === false && options.isOnDemandRevalidate) isrRevalidateSeconds = false;
		else if (previewData === false && cachedValue?.kind === "PAGES" && cachedValue.generatedFromDataRequest) {
			isrRevalidateSeconds = cached?.value.cacheControl?.revalidate ?? false;
			isrExpireSeconds = cached?.value.cacheControl?.expire;
		}
		if (shouldPersistFallbackData && previewData === false) {
			const revalidateSeconds = isrRevalidateSeconds ?? false;
			await options.isrSet(cacheKey, {
				kind: "PAGES",
				html: "",
				pageData: renderProps,
				generatedFromDataRequest: true,
				headers: void 0,
				status: void 0
			}, { cacheControl: isrCacheControl(revalidateSeconds, { expireSeconds: isrExpireSeconds }) });
		}
	}
	if (typeof options.pageModule.getServerSideProps !== "function" && typeof options.pageModule.getStaticProps !== "function" && hasPagesGetInitialProps(options.AppComponent)) {
		const shortCircuit = await loadForegroundAppInitialRenderProps();
		if (shortCircuit) return shortCircuit;
	}
	if (typeof options.pageModule.getServerSideProps !== "function" && typeof options.pageModule.getStaticProps !== "function" && !hasPagesGetInitialProps(options.AppComponent) && hasPagesGetInitialProps(options.pageModule.default)) {
		const { req, res, responsePromise } = getSharedReqRes();
		const initialProps = await loadPagesGetInitialProps(options.pageModule.default, {
			req,
			res,
			err: options.err,
			pathname: options.routePattern,
			query: options.query,
			asPath: options.asPath ?? options.routeUrl,
			locale: options.i18n.locale,
			locales: options.i18n.locales,
			defaultLocale: options.i18n.defaultLocale
		});
		if (isResponseSent(res)) return {
			kind: "response",
			response: await responsePromise
		};
		if (initialProps) {
			pageProps = {
				...pageProps,
				...initialProps
			};
			renderProps = {
				...renderProps,
				pageProps
			};
		}
	}
	if (sendsPagePropsJson) {
		const sentResponse = await takeSentResponse();
		if (sentResponse) return sentResponse;
	}
	return {
		kind: "render",
		documentReqRes: sharedReqRes,
		gsspRes,
		isrRevalidateSeconds,
		isrExpireSeconds,
		pageProps,
		props: renderProps,
		isFallback: false
	};
}
//#endregion
export { assertPages404DoesNotReturnNotFound, buildPagesRedirectProps, getPagesRouteParams, markPagesPrerenderRenderError, matchesPagesStaticPath, mergePagesDataProps, mergePagesNotFoundSourceHeaders, resolvePagesPageData, resolvePagesRedirect, resolvePagesRedirectLocation, resolvePagesRevalidateSeconds, resolvePagesStatusPageRenderPath, setPagesResponseHeader };
