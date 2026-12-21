import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { closeAfterResponse, closeAfterResponseWithBody, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { PRERENDER_REVALIDATE_HEADER } from "../utils/protocol-headers.js";
import { NEXTJS_CACHE_HEADER, NEXTJS_DEPLOYMENT_ID_HEADER, VINEXT_CACHE_HEADER, VINEXT_REVALIDATED_CACHE_TAG_HEADER } from "./headers.js";
import { normalizePathnameForRouteMatch } from "../routing/utils.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { extractLocaleFromUrl, markLocaleRedirect, resolvePagesI18nRequest } from "./pages-i18n.js";
import { buildNextDataNotFoundResponse, buildNextDataPropsJsonResponse, normalizePagesDataRequest, parseNextDataPathname } from "./pages-data-route.js";
import { reportRequestError } from "./instrumentation.js";
import { logRequestError } from "./request-error-log.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { beginRouteCacheability, isRouteCacheabilityIdentityProbe, isRouteCacheabilityProbe, markRouteCacheabilityExplicitResponsePolicy, markRouteCacheabilityFinalResponseUncacheable, recordRouteCacheability } from "../shims/cacheability-classification.js";
import { BROWSER_REVALIDATE_CACHE_CONTROL, NEVER_CACHE_CONTROL, STATIC_CACHE_CONTROL, applyCdnResponseHeaders, hasCdnResponsePolicy, hasExplicitNonCacheableResponsePolicy, isCdnResponsePolicyHeader, shouldUseNextDeployCacheControl } from "./cache-control.js";
import { buildMissIsrCacheControl } from "./isr-decision.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { coalesceOnDemandResponse, isrGet, isrSet, pagesIsrCacheKey, triggerBackgroundRegeneration } from "./isr-cache.js";
import { ensureFetchPatch, setCurrentFetchDraftMode } from "../shims/fetch-cache.js";
import { mergeRouteParamsIntoQuery, parseQueryString } from "../utils/query.js";
import { getScriptNonceFromHeaderSources } from "./csp.js";
import { buildDefaultPagesNotFoundResponse } from "./pages-default-404.js";
import { buildPagesReadinessNextData } from "./pages-readiness.js";
import { resolvePagesPageMethodResponse } from "./pages-page-method.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { pagesPathCacheTag } from "./pages-cache-tag.js";
import { applyPagesPrerenderRevalidateHeader, renderPagesPageResponse } from "./pages-page-response.js";
import { hasPagesGetInitialProps } from "./pages-get-initial-props.js";
import { traceFindPageComponents, tracePagesDocumentStream } from "./pages-execution-tracing.js";
import { markPagesPrerenderRenderError, mergePagesNotFoundSourceHeaders, resolvePagesPageData, resolvePagesStatusPageRenderPath, setPagesResponseHeader } from "./pages-page-data.js";
import { collectAssetTags, resolveClientModuleUrl } from "./pages-asset-tags.js";
import { PAGES_PREVIEW_CACHE_CONTROL, appendPagesPreviewClearCookies, getPagesPreviewState } from "./pages-preview.js";
import { createPagesReqRes } from "./pages-node-compat.js";
import { setFrameworkRequestRoute } from "./request-tracing.js";
//#region src/server/pages-page-handler.ts
async function renderTracedPagesPageResponse(options) {
	let bodyStream;
	try {
		return await renderPagesPageResponse({
			...options,
			traceDocument: async (callback) => {
				const result = await tracePagesDocumentStream(options.routePattern, callback);
				bodyStream = result.bodyStream;
				return result;
			}
		});
	} catch (error) {
		if (bodyStream && !bodyStream.locked) await bodyStream.cancel(error).catch(() => {});
		throw error;
	}
}
function preservePagesBodyMetadata(source, target) {
	const result = preserveFullyBufferedBodyMetadata(source, target);
	if (source.__vinextStreamedHtmlResponse === true) result.__vinextStreamedHtmlResponse = true;
	return result;
}
function finalizePagesPreviewResponse(response, preview) {
	if (preview.data === false && !preview.shouldClear) return response;
	const headers = new Headers(response.headers);
	if (preview.data !== false || preview.shouldClear) applyCdnResponseHeaders(headers, { cacheControl: PAGES_PREVIEW_CACHE_CONTROL });
	if (preview.shouldClear) appendPagesPreviewClearCookies(headers);
	return preservePagesBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
}
function withPagesCacheState(response, state, revalidatedPathname) {
	const headers = new Headers(response.headers);
	if (state === "REVALIDATED") {
		headers.set(NEXTJS_CACHE_HEADER, state);
		headers.delete(VINEXT_CACHE_HEADER);
		if (revalidatedPathname !== void 0) headers.set(VINEXT_REVALIDATED_CACHE_TAG_HEADER, encodeURIComponent(pagesPathCacheTag(revalidatedPathname)));
	} else setCacheStateHeaders(headers, state);
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
function stripPagesNotFoundFramingHeaders(response) {
	if (!response.headers.has("Content-Length") && !response.headers.has("Transfer-Encoding")) return response;
	const headers = new Headers(response.headers);
	headers.delete("Content-Length");
	headers.delete("Transfer-Encoding");
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* `notFoundResHeaders` is the getServerSideProps res as it stands after the
* 404 render: the middleware and next.config headers, the handler's writes,
* then any write from the 404 render's own user code.
*/
function applyPagesErrorCachePolicy(response, revalidateSeconds, expireSeconds, cacheTagPathname, notFoundResHeaders) {
	const headers = new Headers(response.headers);
	recordRouteCacheability(revalidateSeconds === void 0 ? { cacheable: false } : {
		cacheable: revalidateSeconds !== 0,
		cacheControl: buildMissIsrCacheControl(revalidateSeconds, expireSeconds)
	});
	if (hasExplicitNonCacheableResponsePolicy(headers)) return response;
	if (revalidateSeconds === void 0 && notFoundResHeaders?.["cache-control"]) {
		const policyHeaderNames = Array.from(headers.keys()).filter(isCdnResponsePolicyHeader);
		for (const name of policyHeaderNames) headers.delete(name);
		for (const [name, value] of Object.entries(notFoundResHeaders)) if (isCdnResponsePolicyHeader(name)) setPagesResponseHeader(headers, name, value);
	} else if (revalidateSeconds === void 0) applyCdnResponseHeaders(headers, { cacheControl: NEVER_CACHE_CONTROL });
	else applyCdnResponseHeaders(headers, {
		cacheControl: buildMissIsrCacheControl(revalidateSeconds, expireSeconds),
		tags: [pagesPathCacheTag(cacheTagPathname)]
	});
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
function renderErrorResponse(body) {
	const headers = new Headers();
	markPagesPrerenderRenderError(headers);
	return new Response(body, {
		headers,
		status: 500
	});
}
function shouldEmitPagesClientTraceMetadata(pageModule, appComponent) {
	if (typeof pageModule.getServerSideProps === "function") return true;
	if (typeof pageModule.getStaticProps === "function") return false;
	return hasPagesGetInitialProps(pageModule.default) || hasPagesGetInitialProps(appComponent);
}
function buildI18nRenderContext(i18nConfig, locale, currentDefaultLocale, domainLocales) {
	return {
		locale,
		locales: i18nConfig ? i18nConfig.locales : void 0,
		defaultLocale: currentDefaultLocale,
		domainLocales
	};
}
/**
* Create the Pages Router render function (`_renderPage`).
*
* The returned function is self-recursive for 404/500 fallback renders and
* accepts the same options shape the generated entry always passed inline.
*/
function createPagesPageHandler(opts) {
	const { pageRoutes, errorPageRoute, matchRoute, i18nConfig, vinextConfig, buildId, hasMiddleware, appAssetPath, hasRewrites, setSSRContext, getPagesNavigationIsReadyFromSerializedState, setI18nContext, wrapWithRouterContext, router, resetSSRHead, getSSRHeadHTML, setDocumentInitialHead, flushPreloads, getFontLinks, getFontStyles, getFontPreloads, renderToReadableStream, safeJsonStringify, sanitizeDestination, createPageElement, enhancePageElement, AppComponent, DocumentComponent } = opts;
	function renderToStringAsync(element) {
		return renderToReadableStream(element).then((stream) => new Response(stream).text());
	}
	function findNotFoundRoute() {
		for (let i = 0; i < pageRoutes.length; i++) if (pageRoutes[i].pattern === "/404") return pageRoutes[i];
		return errorPageRoute;
	}
	function isrCacheKeyForRequest(i18nCacheVariant) {
		return (_router, pathname) => pagesIsrCacheKey(pathname, buildId ?? void 0, i18nCacheVariant);
	}
	async function renderPage(request, url, manifest, middlewareHeaders, options, initialResponseHeaders) {
		let isDataReq = !!(options && options.isDataReq);
		const requestUrl = new URL(request.url);
		const rawOriginalUrl = options && typeof options.originalUrl === "string" ? options.originalUrl : requestUrl.pathname + requestUrl.search;
		const originalRequestUrl = new URL(rawOriginalUrl, requestUrl);
		const originalRequestPathAndSearch = originalRequestUrl.pathname + originalRequestUrl.search;
		let dataRequestPathname = null;
		let dataRequestSearch = "";
		const initialDataNorm = normalizePagesDataRequest(request, buildId, "", hasMiddleware && vinextConfig.trailingSlash);
		if (!isDataReq) {
			if (initialDataNorm.notFoundResponse) return initialDataNorm.notFoundResponse;
			if (initialDataNorm.isDataReq) {
				isDataReq = true;
				dataRequestPathname = initialDataNorm.normalizedPathname;
				dataRequestSearch = initialDataNorm.search;
				if (url && url.startsWith("/_next/data/")) {
					const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
					url = initialDataNorm.normalizedPathname + qs;
				}
			}
		} else if (initialDataNorm.isDataReq) {
			dataRequestPathname = initialDataNorm.normalizedPathname;
			dataRequestSearch = initialDataNorm.search;
		}
		if (isDataReq && dataRequestPathname === null && buildId) {
			const originalDataMatch = parseNextDataPathname(originalRequestUrl.pathname, buildId);
			if (originalDataMatch) {
				dataRequestPathname = originalDataMatch.pagePathname;
				dataRequestSearch = originalRequestUrl.search;
			}
		}
		const statusCode = options && typeof options.statusCode === "number" ? options.statusCode : void 0;
		const defaultAsPath = isDataReq && dataRequestPathname ? dataRequestPathname + dataRequestSearch : originalRequestPathAndSearch;
		const asPath = options && typeof options.asPath === "string" ? options.asPath : defaultAsPath;
		const renderErrorPageOnMiss = !(options && options.renderErrorPageOnMiss === false);
		const isInternalErrorRender = !!(options && options.__isInternalErrorRender);
		const err = options && options.err;
		const localeInfo = i18nConfig ? resolvePagesI18nRequest(url, i18nConfig, request.headers, new URL(request.url).hostname, vinextConfig.basePath, vinextConfig.trailingSlash) : {
			locale: void 0,
			url,
			hadPrefix: false,
			domainLocale: void 0,
			redirectUrl: void 0
		};
		const locale = localeInfo.locale;
		let routeUrl = localeInfo.url;
		const currentDefaultLocale = i18nConfig ? localeInfo.domainLocale ? localeInfo.domainLocale.defaultLocale : i18nConfig.defaultLocale : void 0;
		const domainLocales = i18nConfig ? i18nConfig.domains : void 0;
		const pageIsrCacheKey = isrCacheKeyForRequest(i18nConfig ? localeInfo.domainLocale ? JSON.stringify([String(localeInfo.domainLocale.domain).toLowerCase(), locale]) : "locale:" + String(locale) : null);
		if (localeInfo.redirectUrl) return markLocaleRedirect(new Response(null, {
			status: 307,
			headers: { Location: localeInfo.redirectUrl }
		}));
		let match = options && options.__forcedRoute ? {
			route: options.__forcedRoute,
			params: {}
		} : matchRoute(routeUrl, pageRoutes);
		let isRouteMissErrorRender = false;
		let renderStatusCodeOverride = statusCode;
		let renderAsPath = asPath;
		if (!match) {
			if (isDataReq) return buildNextDataNotFoundResponse();
			if (!renderErrorPageOnMiss) return buildDefaultPagesNotFoundResponse();
			const notFoundRoute = findNotFoundRoute();
			if (notFoundRoute) {
				match = {
					route: notFoundRoute,
					params: {}
				};
				isRouteMissErrorRender = true;
				renderStatusCodeOverride = 404;
				renderAsPath = routeUrl;
			} else return buildDefaultPagesNotFoundResponse();
		}
		const routePathname = routeUrl.split("?")[0];
		const cachePathname = normalizePathnameForRouteMatch(routePathname);
		let cacheIdentityDiverges = false;
		if (!isRouteMissErrorRender && options?.__forcedRoute === void 0 && cachePathname !== routePathname) {
			const cachePathRoute = matchRoute(cachePathname, pageRoutes)?.route;
			if (cachePathRoute !== match.route) {
				const cachePathModule = cachePathRoute?.module;
				if (match.route.isDynamic && typeof match.route.module.getStaticProps === "function" && cachePathRoute && !cachePathRoute.isDynamic && typeof cachePathModule?.getStaticProps === "function" && typeof cachePathModule.getServerSideProps !== "function" && getPagesPreviewState(request.headers.get("cookie"), { isOnDemandRevalidate: isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate")) }).data === false) {
					match = {
						route: cachePathRoute,
						params: {}
					};
					routeUrl = cachePathname + routeUrl.slice(routePathname.length);
				} else cacheIdentityDiverges = true;
			}
		}
		const { route, params } = match;
		const pageModule = traceFindPageComponents(route.pattern, () => route.module);
		const isStaticPropsRoute = typeof pageModule.getStaticProps === "function";
		const pagesReadiness = buildPagesReadinessNextData({
			pageModule,
			appComponent: AppComponent,
			hasRewrites
		});
		const isCacheabilityProbe = isRouteCacheabilityProbe();
		const isTopLevelPageRoute = !isRouteMissErrorRender && options?.__forcedRoute === void 0;
		const isInitialPropsRender = isTopLevelPageRoute && !isStaticPropsRoute && pagesReadiness.gssp !== true && (pagesReadiness.gip === true || pagesReadiness.appGip === true);
		if (isTopLevelPageRoute) {
			beginRouteCacheability("pages-page", route.pattern);
			if (isRouteCacheabilityIdentityProbe()) return new Response(null, { status: 204 });
			if (pagesReadiness.gssp !== true && !isInitialPropsRender && !isStaticPropsRoute) recordRouteCacheability({
				cacheable: true,
				cacheControl: STATIC_CACHE_CONTROL
			});
			else recordRouteCacheability({ cacheable: false });
		}
		const routeIsrGet = isCacheabilityProbe || cacheIdentityDiverges ? async () => null : isrGet;
		const routeIsrSet = isCacheabilityProbe || cacheIdentityDiverges ? async () => {} : isrSet;
		const isStaticPropsRender = isStaticPropsRoute && typeof pageModule.getServerSideProps !== "function";
		if (!options?.__skipOnDemandCoalesce && !options?.__forcedRoute && !cacheIdentityDiverges && isStaticPropsRoute && isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate"))) {
			const cacheKey = pageIsrCacheKey("pages", routeUrl.split("?")[0]);
			return coalesceOnDemandResponse(cacheKey, request.method, () => renderPage(request, url, manifest, middlewareHeaders, {
				...options,
				__skipOnDemandCoalesce: true
			}, initialResponseHeaders));
		}
		const routePattern = patternToNextFormat(route.pattern);
		const renderStatusCode = renderStatusCodeOverride ?? (routePattern === "/404" ? 404 : routePattern === "/500" ? 500 : void 0);
		const isStatusPageIdentity = (isStaticPropsRender || pagesReadiness.autoExport) && (routePattern === "/404" || routePattern === "/500" || routePattern === "/_error");
		const statusPagePathname = routePattern === "/_error" && renderStatusCode === 404 ? "/404" : routePattern;
		const renderRouteUrl = isStaticPropsRender && isStatusPageIdentity ? resolvePagesStatusPageRenderPath(statusPagePathname, vinextConfig.trailingSlash, originalRequestUrl.pathname) : isStaticPropsRender ? routeUrl.split("?")[0] : routeUrl;
		const routerAsPathSource = isStaticPropsRender ? renderRouteUrl : renderAsPath ?? renderRouteUrl;
		const routerAsPath = i18nConfig ? extractLocaleFromUrl(routerAsPathSource, i18nConfig, locale).url : routerAsPathSource;
		const uCtx = createRequestContext({
			executionContext: getRequestExecutionContext(),
			isOnDemandRevalidate: isOnDemandRevalidateRequest(request.headers.get(PRERENDER_REVALIDATE_HEADER))
		});
		let pageReqRes = null;
		const pageResponseSent = () => pageReqRes?.res.headersSent === true;
		const sendsEarly = isStaticPropsRoute && !isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate"));
		let resolveSentResponse = () => {};
		const sentResponse = new Promise((resolve) => {
			resolveSentResponse = resolve;
		});
		const reportSsrError = async (e) => {
			logRequestError("[vinext] SSR error:", e);
			await reportRequestError(e, {
				path: url,
				method: request.method,
				headers: Object.fromEntries(request.headers.entries())
			}, {
				routerKind: "Pages Router",
				routePath: route.pattern,
				routeType: "render",
				revalidateReason: isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate")) ? "on-demand" : typeof pageModule.getStaticProps === "function" ? "stale" : void 0
			});
		};
		const rendering = runWithRequestContext(uCtx, async () => {
			ensureFetchPatch();
			try {
				setFrameworkRequestRoute(routePattern);
				const isrCachePathname = isStatusPageIdentity ? statusPagePathname : renderRouteUrl.split("?")[0];
				const isNotFoundErrorRender = routePattern === "/404" || routePattern === "/_error" && renderStatusCode === 404;
				const isStatusErrorRender = isNotFoundErrorRender || routePattern === "/500" || routePattern === "/_error" && renderStatusCode === 500;
				const errorPageRevalidateSeconds = isNotFoundErrorRender ? options?.__notFoundRevalidateSeconds : void 0;
				const errorPageExpireSeconds = isNotFoundErrorRender ? options?.__notFoundExpireSeconds : void 0;
				const errorResponseCachePathname = options?.__notFoundCachePathname ?? isrCachePathname;
				const query = mergeRouteParamsIntoQuery(parseQueryString(renderRouteUrl), params);
				const isOnDemandRevalidate = isOnDemandRevalidateRequest(request.headers.get(PRERENDER_REVALIDATE_HEADER));
				const revalidateOnlyGenerated = isOnDemandRevalidate && request.headers.has("x-prerender-revalidate-if-generated");
				const preview = isStaticPropsRoute || typeof pageModule.getServerSideProps === "function" ? getPagesPreviewState(request.headers.get("cookie"), { isOnDemandRevalidate }) : {
					data: false,
					shouldClear: false
				};
				const previewData = preview.data;
				setCurrentFetchDraftMode(previewData !== false);
				const pagesNextData = {
					...pagesReadiness,
					...previewData === false ? {} : { isPreview: true }
				};
				const navigationIsReady = isStaticPropsRender ? false : typeof getPagesNavigationIsReadyFromSerializedState === "function" ? getPagesNavigationIsReadyFromSerializedState(routePattern, originalRequestUrl.search, pagesNextData) : true;
				function applySSRContext(extra) {
					if (typeof setSSRContext === "function") setSSRContext({
						pathname: routePattern,
						query,
						asPath: routerAsPath,
						navigationIsReady,
						locale,
						locales: i18nConfig ? i18nConfig.locales : void 0,
						defaultLocale: currentDefaultLocale,
						domainLocales,
						...extra
					});
					if (i18nConfig && typeof setI18nContext === "function") setI18nContext({
						locale,
						locales: i18nConfig.locales,
						defaultLocale: currentDefaultLocale,
						domainLocales,
						hostname: new URL(request.url).hostname
					});
				}
				applySSRContext({
					isPreview: previewData !== false,
					nextData: pagesNextData
				});
				const PageComponent = pageModule.default;
				if (!PageComponent) return renderErrorResponse("Page has no default export");
				if (!isDataReq && routePattern !== "/_error" && routePattern !== "/404" && routePattern !== "/500" && renderStatusCodeOverride === void 0) {
					const methodResponse = resolvePagesPageMethodResponse({
						hasGetServerSideProps: typeof pageModule.getServerSideProps === "function",
						method: request.method
					});
					if (methodResponse) return methodResponse;
				}
				const pageModuleUrl = resolveClientModuleUrl(manifest, route.filePath, vinextConfig.basePath, vinextConfig.assetPrefix, process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID);
				const appModuleUrl = resolveClientModuleUrl(manifest, appAssetPath, vinextConfig.basePath, vinextConfig.assetPrefix, process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID);
				const serializedPagesNextData = {
					...pagesNextData,
					__vinext: {
						...pagesNextData.__vinext,
						pageModuleUrl,
						appModuleUrl,
						hasMiddleware,
						routeUrl: renderRouteUrl
					}
				};
				const scriptNonce = getScriptNonceFromHeaderSources(request.headers, middlewareHeaders);
				const browserCacheControl = isStaticPropsRoute && !scriptNonce && !options?.__notFoundSourceHeaders ? (initialResponseHeaders ?? middlewareHeaders)?.get("Cache-Control") : null;
				const withBrowserPolicy = (response) => {
					if (browserCacheControl) response.headers.set("Cache-Control", browserCacheControl);
					return response;
				};
				const shouldApplyErrorResponsePolicy = previewData === false && !scriptNonce && isStatusErrorRender && (isStaticPropsRoute || isRouteMissErrorRender || options?.__forcedRoute !== void 0);
				let fontLinkHeader = "";
				let allFontPreloads = [];
				try {
					allFontPreloads = getFontPreloads();
					if (allFontPreloads.length > 0) fontLinkHeader = allFontPreloads.map((p) => "<" + p.href + ">; rel=preload; as=font; type=" + p.type + "; crossorigin").join(", ");
				} catch {}
				const pagesResolvedUrl = (new URL(routeUrl, originalRequestUrl).pathname || "/") + originalRequestUrl.search;
				const createPageReqRes = () => {
					const reqRes = createPagesReqRes({
						body: void 0,
						initialResponseHeaders,
						query,
						request,
						url: originalRequestPathAndSearch
					});
					if (typeof renderStatusCode === "number") reqRes.res.statusCode = renderStatusCode;
					if (options?.__notFoundSourceHeaders) for (const [name, value] of Object.entries(options.__notFoundSourceHeaders)) reqRes.res.setHeader(name, value);
					return reqRes;
				};
				const createForegroundReqRes = () => {
					const reqRes = createPageReqRes();
					pageReqRes = reqRes;
					if (sendsEarly) reqRes.responsePromise.then(resolveSentResponse);
					return reqRes;
				};
				const buildPageResponseOptions = (render) => {
					const pageModuleIds = [];
					if (appAssetPath) pageModuleIds.push(appAssetPath);
					if (route.filePath) pageModuleIds.push(route.filePath);
					const initialStylesheetHrefs = /* @__PURE__ */ new Set();
					return {
						assetTags: collectAssetTags({
							manifest,
							moduleIds: pageModuleIds,
							scriptNonce,
							disableOptimizedLoading: vinextConfig.disableOptimizedLoading,
							basePath: vinextConfig.basePath,
							assetPrefix: vinextConfig.assetPrefix,
							deploymentId: process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID,
							crossOrigin: vinextConfig.crossOrigin,
							initialStylesheetHrefs
						}),
						buildId,
						clearSsrContext() {
							if (typeof setSSRContext === "function") setSSRContext(null);
						},
						createPageElement(currentProps) {
							const el = createPageElement(PageComponent, AppComponent, currentProps);
							return typeof wrapWithRouterContext === "function" ? wrapWithRouterContext(el) : el;
						},
						enhancePageElement(renderPageOpts) {
							const el = enhancePageElement(PageComponent, AppComponent, render.renderProps, renderPageOpts);
							return typeof wrapWithRouterContext === "function" ? wrapWithRouterContext(el) : el;
						},
						DocumentComponent,
						err: err instanceof Error ? err : void 0,
						flushPreloads: typeof flushPreloads === "function" ? flushPreloads : void 0,
						fontLinkHeader,
						fontPreloads: allFontPreloads,
						getFontLinks,
						getFontStyles,
						getSSRHeadHTML: typeof getSSRHeadHTML === "function" ? getSSRHeadHTML : void 0,
						clientTraceMetadata: shouldEmitPagesClientTraceMetadata(pageModule, AppComponent) ? vinextConfig.clientTraceMetadata : void 0,
						documentReqRes: render.documentReqRes,
						gsspRes: render.gsspRes,
						isInitialPropsRender,
						isrCacheKey: pageIsrCacheKey,
						isrCachePathname,
						expireSeconds: render.expireSeconds,
						isrRevalidateSeconds: render.isrRevalidateSeconds,
						isStaticPropsRoute,
						isrSet: routeIsrSet,
						i18n: buildI18nRenderContext(i18nConfig, locale, currentDefaultLocale, domainLocales),
						isFallback: render.isFallback,
						pageProps: render.pageProps,
						props: render.renderProps,
						params,
						query,
						renderDocumentToString(element) {
							return renderToStringAsync(element);
						},
						renderToReadableStream,
						resetSSRHead: typeof resetSSRHead === "function" ? resetSSRHead : void 0,
						setDocumentInitialHead: typeof setDocumentInitialHead === "function" ? setDocumentInitialHead : void 0,
						routePattern,
						routeUrl: renderRouteUrl,
						safeJsonStringify,
						scriptNonce,
						initialStylesheetHrefs,
						crossOrigin: vinextConfig.crossOrigin,
						disableOptimizedLoading: vinextConfig.disableOptimizedLoading,
						statusCode: renderStatusCodeOverride ?? (isStaticPropsRoute || !render.documentReqRes ? renderStatusCode : void 0),
						nextData: serializedPagesNextData
					};
				};
				const withErrorStatusCode = (pageProps, renderProps) => {
					if (routePattern === "/_error" && typeof renderStatusCode === "number" && renderProps.pageProps !== void 0) {
						const statusPageProps = {
							...pageProps,
							statusCode: renderStatusCode
						};
						return {
							pageProps: statusPageProps,
							renderProps: {
								...renderProps,
								pageProps: statusPageProps
							}
						};
					}
					return {
						pageProps,
						renderProps
					};
				};
				const pageDataResult = await resolvePagesPageData({
					isDataReq,
					err: err instanceof Error ? err : void 0,
					applyRequestContexts: applySSRContext,
					basePath: vinextConfig.basePath,
					deploymentId: process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID,
					htmlLimitedBots: vinextConfig.htmlLimitedBots,
					createGsspReqRes: createForegroundReqRes,
					createRegenerationReqRes: createPageReqRes,
					createAppTree(appTreeProps) {
						const el = createPageElement(PageComponent, AppComponent, appTreeProps);
						return typeof wrapWithRouterContext === "function" ? wrapWithRouterContext(el) : el;
					},
					createPageElement(currentProps) {
						const el = createPageElement(PageComponent, AppComponent, currentProps);
						return typeof wrapWithRouterContext === "function" ? wrapWithRouterContext(el) : el;
					},
					fontLinkHeader,
					i18n: buildI18nRenderContext(i18nConfig, locale, currentDefaultLocale, domainLocales),
					staticPathsDefaultLocale: i18nConfig?.defaultLocale,
					isrCacheKey: pageIsrCacheKey,
					isrGet: routeIsrGet,
					hasPrerenderedPages: getCdnCacheAdapter().hasPrerenderedPages,
					isrSet: routeIsrSet,
					expireSeconds: vinextConfig.expireTime,
					isBuildTimePrerendering: typeof process !== "undefined" && process.env && process.env.VINEXT_PRERENDER === "1",
					validatePropsSerialization: process.env.NODE_ENV !== "production" || process.env.VINEXT_PRERENDER === "1",
					isOnDemandRevalidate,
					revalidateOnlyGenerated,
					regeneratesStoredEntry: getRequestExecutionContext()?.isStoredEntryRegeneration === true,
					previewData,
					pageModule,
					AppComponent,
					router,
					params,
					query,
					asPath: routerAsPath,
					resolvedUrl: pagesResolvedUrl,
					async renderIsrDocument(regeneration) {
						const renderAllReady = async (element) => {
							const stream = await renderToReadableStream(element);
							await stream.allReady;
							return stream;
						};
						await (await renderPagesPageResponse({
							...buildPageResponseOptions({
								documentReqRes: regeneration.documentReqRes,
								expireSeconds: regeneration.expireSeconds,
								gsspRes: null,
								isFallback: false,
								isrRevalidateSeconds: regeneration.revalidateSeconds,
								...withErrorStatusCode(regeneration.pageProps, regeneration.props)
							}),
							isStaleRegeneration: true,
							renderDocumentToString: (element) => renderAllReady(element).then((stream) => new Response(stream).text()),
							renderToReadableStream: renderAllReady
						})).body?.cancel();
					},
					route: { isDynamic: route.isDynamic },
					routePattern,
					routeUrl: renderRouteUrl,
					isrCachePathname,
					runInFreshUnifiedContext(callback) {
						const revalCtx = createRequestContext({ executionContext: null });
						return runWithRequestContext(revalCtx, async () => {
							ensureFetchPatch();
							try {
								return await callback();
							} finally {
								await closeAfterResponse(revalCtx);
							}
						});
					},
					safeJsonStringify,
					sanitizeDestination,
					scriptNonce,
					statusCode: renderStatusCode,
					notFoundSourceHeaders: options?.__notFoundSourceHeaders,
					triggerBackgroundRegeneration,
					nextData: serializedPagesNextData,
					userAgent: request.headers.get("user-agent") ?? void 0,
					ifNoneMatch: request.headers.get("if-none-match") ?? void 0,
					ifModifiedSince: request.headers.get("if-modified-since") ?? void 0,
					requestCacheControl: request.headers.get("cache-control") ?? void 0
				});
				if (pageDataResult.kind === "notFound") {
					const notFoundRoute = findNotFoundRoute();
					let notFoundResponse;
					if (notFoundRoute && routePattern !== "/404" && routePattern !== "/_error") notFoundResponse = await renderPage(request, url, manifest, middlewareHeaders, {
						statusCode: 404,
						asPath: routerAsPath,
						renderErrorPageOnMiss: false,
						__forcedRoute: notFoundRoute,
						__notFoundRevalidateSeconds: pageDataResult.revalidateSeconds,
						__notFoundExpireSeconds: pageDataResult.expireSeconds,
						__notFoundCachePathname: isrCachePathname,
						__notFoundSourceHeaders: pageDataResult.responseHeaders
					}, initialResponseHeaders);
					else notFoundResponse = mergePagesNotFoundSourceHeaders(buildDefaultPagesNotFoundResponse(), pageDataResult.responseHeaders);
					notFoundResponse = stripPagesNotFoundFramingHeaders(notFoundResponse);
					if (isOnDemandRevalidate) notFoundResponse = withPagesCacheState(notFoundResponse, "REVALIDATED", isrCachePathname);
					else if (pageDataResult.cacheState) notFoundResponse = withPagesCacheState(notFoundResponse, pageDataResult.cacheState);
					if (pageDataResult.revalidateSeconds !== void 0) applyPagesPrerenderRevalidateHeader(notFoundResponse.headers, pageDataResult.revalidateSeconds);
					return finalizePagesPreviewResponse(withBrowserPolicy(notFoundResponse), preview);
				}
				if (pageDataResult.kind === "response") {
					if (sendsEarly && pageResponseSent()) return pageDataResult.response;
					let response = isOnDemandRevalidate && pageDataResult.onDemandRevalidateSuccess !== false ? withPagesCacheState(pageDataResult.response, "REVALIDATED", isrCachePathname) : pageDataResult.response;
					if (shouldApplyErrorResponsePolicy) response = applyPagesErrorCachePolicy(response, errorPageRevalidateSeconds, errorPageExpireSeconds, errorResponseCachePathname, options?.__notFoundSourceHeaders);
					return finalizePagesPreviewResponse(withBrowserPolicy(response), preview);
				}
				const { pageProps, renderProps } = withErrorStatusCode(pageDataResult.pageProps, previewData !== false ? {
					...pageDataResult.props,
					__N_PREVIEW: true
				} : pageDataResult.props);
				const gsspRes = pageDataResult.gsspRes;
				const documentReqRes = serializedPagesNextData.autoExport === true && !options?.__notFoundSourceHeaders ? null : pageDataResult.documentReqRes ?? createForegroundReqRes();
				const isrRevalidateSeconds = pageDataResult.isrRevalidateSeconds;
				if (isStaticPropsRoute && preview.data === false && !preview.shouldClear && isrRevalidateSeconds !== null) recordRouteCacheability({
					cacheable: isrRevalidateSeconds !== 0,
					cacheControl: buildMissIsrCacheControl(isrRevalidateSeconds, vinextConfig.expireTime)
				});
				const isrExpireSeconds = pageDataResult.isrExpireSeconds;
				const isFallbackRender = pageDataResult.isFallback === true;
				if (isFallbackRender) applySSRContext({
					query: {},
					asPath: routePattern,
					navigationIsReady: false,
					isFallback: true
				});
				if (isDataReq && routePattern !== "/500") {
					const headers = new Headers();
					let resHasCacheControl = false;
					if (gsspRes && typeof gsspRes.getHeaders === "function") {
						const gsspHeaders = gsspRes.getHeaders();
						for (const k of Object.keys(gsspHeaders)) {
							const v = gsspHeaders[k];
							if (v === void 0 || v === null) continue;
							if (k.toLowerCase() === "set-cookie" && Array.isArray(v)) for (const cookie of v) headers.append(k, String(cookie));
							else headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
						}
						resHasCacheControl = headers.has("Cache-Control");
					} else if (isInitialPropsRender && documentReqRes) {
						const resHeaders = documentReqRes.res.getHeaders();
						for (const [name, value] of Object.entries(resHeaders)) if (isCdnResponsePolicyHeader(name)) setPagesResponseHeader(headers, name, value);
						resHasCacheControl = Boolean(resHeaders["cache-control"]);
					}
					if (hasCdnResponsePolicy(headers)) markRouteCacheabilityExplicitResponsePolicy();
					if (gsspRes || isInitialPropsRender) {
						if (!resHasCacheControl) headers.set("Cache-Control", NEVER_CACHE_CONTROL);
					} else if (isStaticPropsRoute) {
						if (isrRevalidateSeconds !== null) applyCdnResponseHeaders(headers, {
							cacheControl: buildMissIsrCacheControl(isrRevalidateSeconds, vinextConfig.expireTime),
							tags: [pagesPathCacheTag(isrCachePathname)]
						});
						else if (shouldUseNextDeployCacheControl()) headers.set("Cache-Control", BROWSER_REVALIDATE_CACHE_CONTROL);
					}
					if (routePattern !== "/_error") {
						const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
						if (deploymentId) headers.set(NEXTJS_DEPLOYMENT_ID_HEADER, deploymentId);
					}
					return finalizePagesPreviewResponse(withBrowserPolicy(buildNextDataPropsJsonResponse(renderProps, safeJsonStringify, { headers })), preview);
				}
				let pageResponse = await renderTracedPagesPageResponse({
					...buildPageResponseOptions({
						documentReqRes,
						expireSeconds: isrExpireSeconds,
						gsspRes,
						isFallback: isFallbackRender,
						isrRevalidateSeconds,
						pageProps,
						renderProps
					}),
					isOnDemandRevalidate,
					userAgent: request.headers.get("user-agent") ?? void 0,
					ifNoneMatch: request.headers.get("if-none-match") ?? void 0,
					ifModifiedSince: request.headers.get("if-modified-since") ?? void 0,
					requestCacheControl: request.headers.get("cache-control") ?? void 0
				});
				if (sendsEarly && pageResponseSent()) return pageResponse;
				if (shouldApplyErrorResponsePolicy) pageResponse = applyPagesErrorCachePolicy(pageResponse, errorPageRevalidateSeconds, errorPageExpireSeconds, errorResponseCachePathname, options?.__notFoundSourceHeaders ? documentReqRes?.res.getHeaders() ?? options.__notFoundSourceHeaders : void 0);
				return finalizePagesPreviewResponse(withBrowserPolicy(pageResponse), preview);
			} catch (e) {
				await reportSsrError(e);
				if (sendsEarly && pageResponseSent()) return sentResponse;
				if (!isInternalErrorRender && (!isDataReq || routePattern === "/500")) {
					let errorRoute = null;
					for (let i = 0; i < pageRoutes.length; i++) if (pageRoutes[i].pattern === "/500") {
						errorRoute = pageRoutes[i];
						break;
					}
					if (!errorRoute && errorPageRoute) {
						traceFindPageComponents("/500", () => void 0);
						errorRoute = errorPageRoute;
					}
					if (errorRoute) try {
						return await renderPage(request, url, manifest, middlewareHeaders, {
							statusCode: 500,
							asPath: url,
							renderErrorPageOnMiss: false,
							__isInternalErrorRender: true,
							__forcedRoute: errorRoute,
							err: e instanceof Error ? e : new Error(String(e))
						}, initialResponseHeaders);
					} catch (errorPageErr) {
						console.error("[vinext] Error page render failed:", errorPageErr);
					}
				}
				return renderErrorResponse("Internal Server Error");
			}
		});
		if (!sendsEarly) return closeAfterResponseWithBody(await rendering, uCtx);
		const settled = await Promise.race([rendering.then((response) => ({
			response,
			rendered: true
		})), sentResponse.then((response) => ({
			response,
			rendered: false
		}))]);
		if (pageResponseSent()) markRouteCacheabilityFinalResponseUncacheable("_app or _document sent the response of a getStaticProps page");
		if (!settled.rendered) getRequestExecutionContext()?.waitUntil(rendering.then(() => void 0, () => void 0));
		return closeAfterResponseWithBody(settled.response, uCtx);
	}
	return renderPage;
}
//#endregion
export { createPagesPageHandler, finalizePagesPreviewResponse, renderTracedPagesPageResponse, shouldEmitPagesClientTraceMetadata };
