import { closeAfterResponse, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { createValidFileMatcher, findFileWithExts } from "../routing/file-matcher.js";
import { isBotUserAgent } from "../utils/html-limited-bots.js";
import { PRERENDER_REVALIDATE_HEADER } from "../utils/protocol-headers.js";
import { NEXTJS_CACHE_HEADER, NEXTJS_DEPLOYMENT_ID_HEADER } from "./headers.js";
import { sanitizeDestination } from "../config/config-matchers.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { matchRoute } from "../routing/pages-router.js";
import { isDangerousScheme } from "../shims/url-safety.js";
import { extractLocaleFromUrl as extractLocaleFromUrl$1, resolvePagesI18nRequest } from "./pages-i18n.js";
import { importModule, reportRequestError } from "./instrumentation.js";
import { logRequestError } from "./request-error-log.js";
import { NEVER_CACHE_CONTROL } from "./cache-control.js";
import { buildMissIsrCacheControl } from "./isr-decision.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import "./isr-cache.js";
import { ensureFetchPatch, setCurrentFetchDraftMode } from "../shims/fetch-cache.js";
import { mergeRouteParamsIntoQuery, parseQueryString } from "../utils/query.js";
import "../shims/router-state.js";
import { withScriptNonce } from "../shims/script-nonce-context.js";
import { createInlineScriptTag, createNonceAttribute, safeJsonStringify } from "./html.js";
import { createDocumentPlaceholderToken, getDocumentHeadOpenMarker } from "../shims/document-placeholders.js";
import { applyDocumentAssetProps, extractDocumentAssetProps, markDocumentAssetPropsProtectedTags, stripDocumentAssetPropsProtectionMarkers } from "./pages-document-asset-props.js";
import { spliceDocumentHeadClose, spliceDocumentHeadOpen, spliceDocumentScripts, splitDocumentAtMain } from "./pages-document-splice.js";
import { getClientTraceMetadataHTML } from "./client-trace-metadata.js";
import { getScriptNonceFromNodeHeaderSources } from "./csp.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { logRequest, now } from "./request-log.js";
import { buildDefaultPagesNotFoundResponse } from "./pages-default-404.js";
import { buildPagesReadinessNextData } from "./pages-readiness.js";
import { resolvePagesPageMethodResponse } from "./pages-page-method.js";
import { loadUserDocumentInitialProps, runDocumentRenderPage } from "./pages-document-initial-props.js";
import { callDocumentGetInitialProps } from "./document-initial-head.js";
import { hasPagesGetInitialProps, loadDevAppInitialProps, loadPagesGetInitialProps } from "./pages-get-initial-props.js";
import { isSerializableProps } from "./pages-serializable-props.js";
import { traceFindPageComponents, tracePagesData, tracePagesDocument, tracePagesDocumentStream } from "./pages-execution-tracing.js";
import { assertPages404DoesNotReturnNotFound, buildPagesRedirectProps, getPagesRouteParams, matchesPagesStaticPath, mergePagesDataProps, resolvePagesRedirect, resolvePagesRedirectLocation, resolvePagesRevalidateSeconds, resolvePagesStatusPageRenderPath } from "./pages-page-data.js";
import { createPagesDevModuleUrl } from "./pages-dev-module-url.js";
import { collectPagesDevInitialStylesheetHeadHTML } from "./pages-dev-stylesheets.js";
import { createPagesDevHydrationScript } from "./pages-dev-hydration.js";
import { PAGES_PREVIEW_CACHE_CONTROL, appendPagesPreviewClearCookies, getPagesPreviewState } from "./pages-preview.js";
import { attachPagesRequestCookies } from "./pages-node-compat.js";
import { randomUUID } from "node:crypto";
import React from "react";
import { renderToReadableStream } from "react-dom/server";
//#region src/server/dev-server.ts
/**
* Render a React element to a string using renderToReadableStream.
*
* Uses the edge-compatible Web Streams API. Waits for all Suspense
* boundaries to resolve via stream.allReady before collecting output.
* Used for _document rendering and error pages (small, non-streaming).
*/
async function renderToStringAsync(element) {
	const stream = await renderToReadableStream(element);
	await stream.allReady;
	return new Response(stream).text();
}
function applyDevPagesPreviewHeaders(headers, preview) {
	const removeHeader = (name) => {
		for (const key of Object.keys(headers)) if (key.toLowerCase() === name) delete headers[key];
	};
	if (preview.data !== false) {
		removeHeader("cache-control");
		headers["Cache-Control"] = PAGES_PREVIEW_CACHE_CONTROL;
	}
	if (preview.shouldClear) {
		const clearHeaders = new Headers();
		for (const [key, value] of Object.entries(headers)) {
			if (key.toLowerCase() !== "set-cookie") continue;
			if (Array.isArray(value)) for (const cookie of value) clearHeaders.append("Set-Cookie", String(cookie));
			else clearHeaders.append("Set-Cookie", String(value));
			delete headers[key];
		}
		appendPagesPreviewClearCookies(clearHeaders);
		headers["Set-Cookie"] = clearHeaders.getSetCookie();
	}
}
function applyDevPagesPreviewResponse(res, preview) {
	const headers = res.getHeaders();
	applyDevPagesPreviewHeaders(headers, preview);
	for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
}
const DEV_PAGES_CACHE_CONTROL = "no-cache, must-revalidate";
const PAGES_CACHE_ONE_YEAR_SECONDS = 31536e3;
function applyDevPagesCacheHeaders(res, state, cacheControl = DEV_PAGES_CACHE_CONTROL) {
	res.setHeader(NEXTJS_CACHE_HEADER, state);
	res.setHeader("Cache-Control", cacheControl);
}
function buildDevPagesTerminalCacheControl(revalidateSeconds, expireSeconds) {
	if (revalidateSeconds === false) return `s-maxage=${PAGES_CACHE_ONE_YEAR_SECONDS}`;
	return buildMissIsrCacheControl(revalidateSeconds, expireSeconds);
}
/**
* Emit a `getServerSideProps` / `getStaticProps` `{ redirect }` result.
*
* For an HTML request we write a real HTTP redirect (`Location`). For a
* `_next/data` request we instead reply 200 with `__N_REDIRECT` /
* `__N_REDIRECT_STATUS` in pageProps so the client router re-dispatches a
* fresh client navigation (which supersedes the in-flight one) rather than
* the fetch transparently following an HTTP redirect to non-JSON HTML. This
* mirrors the production path in `pages-page-data.ts`
* (`buildPagesRedirectResponse`) and Next.js's `render.tsx` `__N_REDIRECT`
* handling. See AGENTS.md "dev and prod server parity".
*/
function writeGsspRedirect(res, redirect, isDataReq, props, options) {
	const resolved = resolvePagesRedirect(redirect, {
		method: options.method,
		routeUrl: options.routeUrl,
		sanitizeDestination
	});
	const redirectProps = buildPagesRedirectProps(resolved, {
		...props,
		pageProps: props.pageProps
	});
	if (options.method === "getServerSideProps" && !res.getHeader("Cache-Control")) res.setHeader("Cache-Control", NEVER_CACHE_CONTROL);
	const gsspHeaders = Object.fromEntries(Object.entries(res.getHeaders()).filter((entry) => entry[1] !== void 0));
	if (isDangerousScheme(resolved.destination)) {
		const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
		const headers = {
			...gsspHeaders,
			"Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
			"Content-Type": "text/plain; charset=utf-8"
		};
		if (deploymentId) headers[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
		res.writeHead(500, headers);
		res.end("Invalid redirect destination");
		return;
	}
	if (isDataReq) {
		const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
		const dataHeaders = {
			...gsspHeaders,
			"Content-Type": "application/json"
		};
		if (deploymentId) dataHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
		res.writeHead(200, dataHeaders);
		res.end(JSON.stringify({ ...redirectProps }));
		return;
	}
	const location = resolvePagesRedirectLocation(resolved, options.basePath);
	res.writeHead(resolved.statusCode, {
		...gsspHeaders,
		Location: location,
		...resolved.statusCode === 308 ? { Refresh: `0;url=${location}` } : {}
	});
	res.end(location);
}
function stripDevPagesNotFoundFramingHeaders(res) {
	res.removeHeader("Content-Length");
	res.removeHeader("Transfer-Encoding");
}
/**
* Vite's `transformIndexHtml` treats its URL as the HTML document's path, so
* the request query carries no meaning there. Since Vite 8.3.3 it also maps
* `/?q` onto the project root directory and then watches the filesystem root
* for each inline `<style>` proxy module, so pass the bare path.
*/
function toHtmlTransformPath(url) {
	return stripViteModuleQuery(url);
}
/**
* Stream a Pages Router page response using progressive SSR.
*
* Sends the HTML shell (head, layout, Suspense fallbacks) immediately
* when the React shell is ready, then streams Suspense content as it
* resolves. This gives the browser content to render while slow data
* loads are still in flight.
*
* `__NEXT_DATA__` and the hydration script are appended after the body
* stream completes (the data is known before rendering starts, but
* deferring them reduces TTFB and lets the browser start parsing the
* shell sooner).
*/
async function streamPageToResponseImpl(routePattern, res, element, options) {
	const { url, server, runner, fontHeadHTML, assetHeadHTML = "", scripts, DocumentComponent, statusCode, extraHeaders, getHeadHTML, getTailHeadHTML, enhancePageElement, scriptNonce, documentContext, setDocumentInitialHead, crossOrigin, bufferBodyBeforeHeaders = false, preserveExistingContentType = false, onDocumentBody } = options;
	const renderDocument = async () => {
		const documentRenderPage = await runDocumentRenderPage({
			DocumentComponent,
			enhancePageElement,
			renderToReadableStream,
			renderStylesToString: renderToStringAsync,
			scriptNonce,
			context: documentContext
		});
		if (res.headersSent || res.writableEnded) return {
			documentRenderPage,
			responseSent: true
		};
		let bodyStream;
		if (documentRenderPage.status === "rendered") {
			const synthesised = documentRenderPage.bodyHtml;
			bodyStream = new ReadableStream({ start(controller) {
				controller.enqueue(new TextEncoder().encode(synthesised));
				controller.close();
			} });
		} else bodyStream = await renderToReadableStream(element);
		if (documentRenderPage.status === "skipped") await callDocumentGetInitialProps(DocumentComponent, setDocumentInitialHead);
		else setDocumentInitialHead?.(documentRenderPage.head);
		return {
			bodyStream,
			documentRenderPage,
			responseSent: false,
			waitForBody: documentRenderPage.status === "skipped"
		};
	};
	const documentResult = await tracePagesDocumentStream(routePattern, renderDocument);
	if (documentResult.responseSent) return;
	const { bodyStream, documentRenderPage } = documentResult;
	if (!bodyStream) throw new Error("Pages document render did not produce a body stream");
	onDocumentBody?.(bodyStream);
	const headHTML = getHeadHTML();
	const ssrHeadMarkerId = randomUUID();
	const ssrHeadStartMarker = `<!--VINEXT_SSR_HEAD_START:${ssrHeadMarkerId}-->`;
	const ssrHeadEndMarker = `<!--VINEXT_SSR_HEAD_END:${ssrHeadMarkerId}-->`;
	const streamBodyMarker = `<!--VINEXT_STREAM_BODY:${ssrHeadMarkerId}-->`;
	const documentToken = createDocumentPlaceholderToken();
	let tailHeadHTML = getTailHeadHTML?.() ?? "";
	if (documentRenderPage.status === "rendered" && documentRenderPage.stylesHTML) {
		if (tailHeadHTML) tailHeadHTML += "\n  ";
		tailHeadHTML += documentRenderPage.stylesHTML;
	}
	let shellTemplate;
	let documentAssetProps = {};
	const protectedAssetMarker = `data-vinext-document-asset-props-protected-${randomUUID()}`;
	const protectAssetTags = (html) => markDocumentAssetPropsProtectedTags(html, protectedAssetMarker);
	const applyGeneratedAssetProps = (html, props, scriptOwner) => protectAssetTags(applyDocumentAssetProps(html, props, {
		configuredCrossOrigin: crossOrigin,
		scriptOwner
	}));
	if (DocumentComponent) {
		const docProps = documentRenderPage.status === "skipped" ? await loadUserDocumentInitialProps(DocumentComponent) : documentRenderPage.docProps;
		const docElement = docProps ? React.createElement(DocumentComponent, docProps) : React.createElement(DocumentComponent);
		const { withDocumentPlaceholders } = await runner.import("vinext/document-placeholders");
		const renderedDocument = extractDocumentAssetProps(await renderToStringAsync(withDocumentPlaceholders(docElement, documentToken)), documentToken);
		documentAssetProps = renderedDocument.props;
		let docHtml = protectAssetTags(renderedDocument.html);
		const generatedScripts = applyGeneratedAssetProps(scripts, renderedDocument.props, "next-script");
		const generatedAssetHeadHTML = applyGeneratedAssetProps(assetHeadHTML, renderedDocument.props, "next-script");
		docHtml = spliceDocumentHeadClose(docHtml, documentToken, headHTML || fontHeadHTML || generatedAssetHeadHTML || tailHeadHTML ? `${ssrHeadStartMarker}${protectAssetTags(headHTML)}${ssrHeadEndMarker}  ${protectAssetTags(fontHeadHTML)}\n  ${generatedAssetHeadHTML}\n  ${protectAssetTags(tailHeadHTML)}\n` : "");
		docHtml = spliceDocumentScripts(docHtml, documentToken, generatedScripts);
		const main = splitDocumentAtMain(docHtml, documentToken);
		shellTemplate = main.prefix + streamBodyMarker + main.suffix;
	} else {
		const generatedScripts = applyGeneratedAssetProps(scripts, {}, "next-script");
		const generatedAssetHeadHTML = applyGeneratedAssetProps(assetHeadHTML, {}, "next-script");
		shellTemplate = `<!DOCTYPE html>
<html>
<head${getDocumentHeadOpenMarker(documentToken)}>
  ${ssrHeadStartMarker}${protectAssetTags(headHTML)}${ssrHeadEndMarker}
  ${protectAssetTags(fontHeadHTML)}
  ${generatedAssetHeadHTML}
  ${protectAssetTags(tailHeadHTML)}
</head>
<body>
  <div id="__next">${streamBodyMarker}</div>
  ${generatedScripts}
</body>
</html>`;
	}
	let transformedShell = await server.transformIndexHtml(toHtmlTransformPath(url), shellTemplate);
	transformedShell = stripDocumentAssetPropsProtectionMarkers(applyDocumentAssetProps(transformedShell, documentAssetProps, {
		configuredCrossOrigin: crossOrigin,
		protectedAssetMarker,
		scriptOwner: "next-script"
	}), protectedAssetMarker);
	const ssrHeadStart = transformedShell.indexOf(ssrHeadStartMarker);
	const ssrHeadEnd = transformedShell.indexOf(ssrHeadEndMarker);
	let transformedHeadHTML = "";
	if (ssrHeadStart !== -1 && ssrHeadEnd > ssrHeadStart) {
		const ssrHeadHTML = transformedShell.slice(ssrHeadStart + ssrHeadStartMarker.length, ssrHeadEnd);
		const moveToHeadOpen = transformedShell.includes(getDocumentHeadOpenMarker(documentToken));
		if (moveToHeadOpen) transformedHeadHTML = ssrHeadHTML;
		transformedShell = transformedShell.slice(0, ssrHeadStart) + (moveToHeadOpen ? "" : ssrHeadHTML) + transformedShell.slice(ssrHeadEnd + ssrHeadEndMarker.length);
	}
	transformedShell = spliceDocumentHeadOpen(transformedShell, documentToken, transformedHeadHTML);
	const markerIdx = transformedShell.indexOf(streamBodyMarker);
	const prefix = transformedShell.slice(0, markerIdx);
	const suffix = transformedShell.slice(markerIdx + streamBodyMarker.length);
	const bufferedBody = bufferBodyBeforeHeaders ? await new Response(bodyStream).text() : null;
	const headers = { "Transfer-Encoding": "chunked" };
	if (!preserveExistingContentType || !res.hasHeader("Content-Type")) headers["Content-Type"] = "text/html; charset=utf-8";
	if (extraHeaders) for (const [key, val] of Object.entries(extraHeaders)) if (Array.isArray(val)) res.setHeader(key, val);
	else headers[key] = val;
	res.writeHead(statusCode ?? res.statusCode, headers);
	res.write(prefix);
	if (bufferedBody !== null) {
		res.end(bufferedBody + suffix);
		return;
	}
	const reader = bodyStream.getReader();
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			res.write(value);
		}
	} finally {
		reader.releaseLock();
	}
	res.end(suffix);
}
async function streamPageToResponse(...args) {
	let bodyStream;
	try {
		await streamPageToResponseImpl(args[0], args[1], args[2], {
			...args[3],
			onDocumentBody(stream) {
				bodyStream = stream;
			}
		});
	} catch (error) {
		if (bodyStream && !bodyStream.locked) await bodyStream.cancel(error).catch(() => {});
		throw error;
	}
}
/**
* Extract locale prefix from a URL path.
* e.g. /fr/about -> { locale: "fr", url: "/about", hadPrefix: true }
*      /about    -> { locale: "en", url: "/about", hadPrefix: false } (defaultLocale)
*/
function extractLocaleFromUrl(url, i18nConfig) {
	return extractLocaleFromUrl$1(url, i18nConfig);
}
/**
* Create an SSR request handler for the Pages Router.
*
* For each request:
* 1. Match the URL against discovered routes
* 2. Load the page module via the ModuleRunner
* 3. Call getServerSideProps/getStaticProps if present
* 4. Render the component to HTML
* 5. Wrap in _document shell and send response
*/
function createSSRHandler(server, runner, routes, pagesDir, i18nConfig, fileMatcher, basePath = "", trailingSlash = false, hasMiddleware = false, hasRewrites = false, clientTraceMetadata, htmlLimitedBots, reactStrictMode = false, expireTime = PAGES_CACHE_ONE_YEAR_SECONDS, crossOrigin, buildId = process.env.__VINEXT_BUILD_ID ?? "development", clientMiddlewareMatcher, classifyPageRoute) {
	const matcher = fileMatcher ?? createValidFileMatcher();
	const pagePatterns = routes.map((r) => patternToNextFormat(r.pattern));
	const pageLoaders = routes.map((route) => ({
		pattern: patternToNextFormat(route.pattern),
		moduleSource: createPagesDevModuleUrl(server.config.root, route.filePath, "/"),
		dataKind: classifyPageRoute?.(route) ?? "none"
	}));
	const errorFile = findFileWithExts(pagesDir, "_error", matcher);
	pageLoaders.push({
		pattern: "/_error",
		moduleSource: errorFile ? createPagesDevModuleUrl(server.config.root, errorFile, "/") : "next/error",
		dataKind: "none"
	});
	const _alsRegistration = Promise.all([runner.import("vinext/head-state"), runner.import("vinext/router-state")]);
	_alsRegistration.catch(() => {});
	return async (req, res, url, statusCode, isDataReq = false, originalUrl = url) => {
		const _reqStart = now();
		let _compileEnd;
		let _renderEnd;
		attachPagesRequestCookies(req);
		res.on("finish", () => {
			const totalMs = now() - _reqStart;
			const compileMs = _compileEnd !== void 0 ? Math.round(_compileEnd - _reqStart) : void 0;
			const renderMs = _renderEnd !== void 0 && _compileEnd !== void 0 ? Math.round(_renderEnd - _compileEnd) : void 0;
			logRequest({
				method: req.method ?? "GET",
				url,
				status: res.statusCode,
				totalMs,
				compileMs,
				renderMs
			});
		});
		let locale;
		let localeStrippedUrl = url;
		let currentDefaultLocale;
		const domainLocales = i18nConfig?.domains;
		if (i18nConfig) {
			const resolved = resolvePagesI18nRequest(url, i18nConfig, req.headers, req.headers.host, basePath, trailingSlash);
			locale = resolved.locale;
			localeStrippedUrl = resolved.url;
			currentDefaultLocale = resolved.domainLocale?.defaultLocale ?? i18nConfig.defaultLocale;
			if (resolved.redirectUrl) {
				res.writeHead(307, { Location: resolved.redirectUrl });
				res.end();
				return;
			}
		}
		const errorPageContext = {
			basePath,
			buildId,
			clientTraceMetadata,
			pageLoaders,
			hasMiddleware,
			clientMiddlewareMatcher,
			locale: locale ?? currentDefaultLocale,
			locales: i18nConfig?.locales,
			defaultLocale: currentDefaultLocale,
			crossOrigin,
			trailingSlash,
			requestPathname: new URL(originalUrl, "http://vinext.local").pathname
		};
		const match = matchRoute(localeStrippedUrl, routes);
		if (!match) {
			if (isDataReq) {
				const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
				const notFoundHeaders = { "Content-Type": "application/json" };
				if (hasMiddleware) notFoundHeaders["x-nextjs-matched-path"] = `${locale ? `/${locale}` : ""}${localeStrippedUrl}`;
				if (deploymentId) notFoundHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
				res.writeHead(hasMiddleware ? 200 : 404, notFoundHeaders);
				res.end("{}");
				return;
			}
			const requestContext = createRequestContext({ isOnDemandRevalidate: isOnDemandRevalidateRequest(req.headers[PRERENDER_REVALIDATE_HEADER]) });
			const closeRequest = () => void closeAfterResponse(requestContext);
			res.on("finish", closeRequest);
			res.on("close", closeRequest);
			await runWithRequestContext(requestContext, async () => {
				await _alsRegistration;
				await renderErrorPage(server, runner, req, res, url, pagesDir, 404, void 0, matcher, void 0, reactStrictMode, errorPageContext);
			});
			return;
		}
		const { route, params } = match;
		if (statusCode === void 0) {
			if (route.pattern === "/404" && !isDataReq) res.statusCode = 404;
			else if (route.pattern === "/500") res.statusCode = 500;
		}
		req.url = originalUrl;
		const parsedResolvedUrl = new URL(localeStrippedUrl, "http://vinext.local");
		const originalRequestSearch = new URL(originalUrl, "http://vinext.local").search;
		const gsspResolvedUrl = parsedResolvedUrl.pathname + originalRequestSearch;
		let requestAsPath = isDataReq ? gsspResolvedUrl : i18nConfig ? extractLocaleFromUrl$1(originalUrl, i18nConfig, locale).url : originalUrl;
		const userFacingParams = route.isDynamic ? params : null;
		let query = mergeRouteParamsIntoQuery(parseQueryString(url), params);
		const requestContext = createRequestContext({ isOnDemandRevalidate: isOnDemandRevalidateRequest(req.headers[PRERENDER_REVALIDATE_HEADER]) });
		let isStaticPropsRender = false;
		const closeRequest = () => void closeAfterResponse(requestContext);
		res.on("finish", closeRequest);
		res.on("close", closeRequest);
		return runWithRequestContext(requestContext, async () => {
			ensureFetchPatch();
			try {
				await _alsRegistration;
				const routerShim = await importModule(runner, "next/router");
				if (i18nConfig) {
					await runner.import("vinext/i18n-state");
					const i18nCtx = await importModule(runner, "vinext/i18n-context");
					if (typeof i18nCtx.setI18nContext === "function") i18nCtx.setI18nContext({
						locale: locale ?? currentDefaultLocale,
						locales: i18nConfig.locales,
						defaultLocale: currentDefaultLocale,
						domainLocales,
						hostname: req.headers.host?.split(":", 1)[0]
					});
				}
				const { pageModule, AppComponent, appFilePath, DocumentComponent } = await traceFindPageComponents(route.pattern, async () => {
					const pageModule = await importModule(runner, route.filePath);
					const appFilePath = findFileWithExts(pagesDir, "_app", matcher);
					const appModule = appFilePath ? await importModule(runner, appFilePath) : null;
					const docFilePath = findFileWithExts(pagesDir, "_document", matcher);
					const docModule = docFilePath ? await runner.import(docFilePath) : null;
					return {
						pageModule,
						AppComponent: appModule?.default ?? null,
						appFilePath,
						DocumentComponent: docModule?.default ?? null
					};
				});
				isStaticPropsRender = typeof pageModule.getStaticProps === "function" && typeof pageModule.getServerSideProps !== "function";
				if (isStaticPropsRender) {
					query = mergeRouteParamsIntoQuery({}, params);
					const routePattern = patternToNextFormat(route.pattern);
					requestAsPath = routePattern === "/404" || routePattern === "/500" ? resolvePagesStatusPageRenderPath(routePattern, trailingSlash, errorPageContext.requestPathname) : localeStrippedUrl.split("?")[0];
				}
				const requestPreview = typeof pageModule.getStaticProps === "function" || typeof pageModule.getServerSideProps === "function" ? getPagesPreviewState(req.headers.cookie, { isOnDemandRevalidate: isOnDemandRevalidateRequest(req.headers[PRERENDER_REVALIDATE_HEADER]) }) : {
					data: false,
					shouldClear: false
				};
				const requestPreviewData = requestPreview.data;
				setCurrentFetchDraftMode(requestPreviewData !== false);
				const pagesNextData = {
					...buildPagesReadinessNextData({
						pageModule,
						appComponent: AppComponent,
						hasRewrites
					}),
					...requestPreviewData === false ? {} : { isPreview: true }
				};
				const navigationIsReady = isStaticPropsRender ? false : typeof routerShim.getPagesNavigationIsReadyFromSerializedState === "function" ? routerShim.getPagesNavigationIsReadyFromSerializedState(patternToNextFormat(route.pattern), new URL(url, "http://_").search, pagesNextData) : true;
				if (typeof routerShim.setSSRContext === "function") routerShim.setSSRContext({
					pathname: patternToNextFormat(route.pattern),
					query,
					asPath: requestAsPath,
					navigationIsReady,
					nextData: pagesNextData,
					locale: locale ?? currentDefaultLocale,
					locales: i18nConfig?.locales,
					defaultLocale: currentDefaultLocale,
					domainLocales,
					isPreview: requestPreviewData !== false
				});
				_compileEnd = now();
				const PageComponent = pageModule.default;
				if (!PageComponent) {
					console.error(`[vinext] Page ${route.filePath} has no default export`);
					res.statusCode = 500;
					res.end("Page has no default export");
					return;
				}
				{
					const routePattern = patternToNextFormat(route.pattern);
					if (!isDataReq && routePattern !== "/_error" && routePattern !== "/404" && routePattern !== "/500" && statusCode === void 0) {
						const methodResponse = resolvePagesPageMethodResponse({
							hasGetServerSideProps: typeof pageModule.getServerSideProps === "function",
							method: req.method ?? "GET"
						});
						if (methodResponse) {
							res.statusCode = methodResponse.status;
							const allow = methodResponse.headers.get("allow");
							if (allow) res.setHeader("Allow", allow);
							res.setHeader("Content-Type", "text/plain;charset=UTF-8");
							res.end(await methodResponse.text());
							return;
						}
					}
				}
				let pageProps = {};
				let renderProps = { pageProps };
				if (requestPreviewData !== false) renderProps.__N_PREVIEW = true;
				let isOnDemandRevalidate = false;
				let staticPropsRevalidateSeconds = false;
				let isFallbackRender = false;
				if (typeof pageModule.getStaticPaths === "function" && route.isDynamic) {
					const pathsResult = await pageModule.getStaticPaths({
						locales: i18nConfig?.locales ?? [],
						defaultLocale: i18nConfig?.defaultLocale ?? ""
					});
					const fallback = pathsResult?.fallback ?? false;
					const paths = pathsResult?.paths ?? [];
					const routePattern = patternToNextFormat(route.pattern);
					const routeParams = getPagesRouteParams(routePattern);
					const isValidPath = paths.some((pathEntry) => matchesPagesStaticPath(pathEntry, params, routeParams, localeStrippedUrl, {
						locale,
						locales: i18nConfig?.locales,
						defaultLocale: i18nConfig?.defaultLocale
					}));
					if (fallback === false && !isValidPath && requestPreviewData === false) {
						if (isDataReq) {
							const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
							const notFoundHeaders = { "Content-Type": "application/json" };
							if (deploymentId) notFoundHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
							res.writeHead(404, notFoundHeaders);
							res.end("{\"notFound\":true}");
							return;
						}
						await renderErrorPage(server, runner, req, res, url, pagesDir, 404, routerShim.wrapWithRouterContext, matcher, void 0, reactStrictMode, errorPageContext);
						return;
					}
					const userAgentHeader = req.headers["user-agent"];
					const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] : userAgentHeader;
					const isBotRequest = !!userAgent && isBotUserAgent(userAgent, htmlLimitedBots);
					if (fallback === true && !isValidPath && !isDataReq && !isBotRequest && requestPreviewData === false) {
						isFallbackRender = true;
						if (isFallbackRender && typeof routerShim.setSSRContext === "function") routerShim.setSSRContext({
							pathname: patternToNextFormat(route.pattern),
							query: {},
							asPath: patternToNextFormat(route.pattern),
							navigationIsReady: false,
							locale: locale ?? currentDefaultLocale,
							locales: i18nConfig?.locales,
							defaultLocale: currentDefaultLocale,
							domainLocales,
							isFallback: true
						});
					}
				}
				const gsspExtraHeaders = {};
				const hasAppGetInitialProps = hasPagesGetInitialProps(AppComponent);
				async function loadAppInitialProps() {
					if (!hasAppGetInitialProps) return false;
					const appResult = await loadDevAppInitialProps({
						appComponent: AppComponent,
						appTree: (appTreeProps) => {
							const appTree = React.createElement(AppComponent, {
								...appTreeProps,
								Component: PageComponent,
								router: routerShim.default
							});
							return typeof routerShim.wrapWithRouterContext === "function" ? routerShim.wrapWithRouterContext(appTree) : appTree;
						},
						component: PageComponent,
						req,
						res,
						pathname: patternToNextFormat(route.pattern),
						query,
						asPath: requestAsPath,
						router: routerShim.default,
						locale: locale ?? currentDefaultLocale,
						locales: i18nConfig?.locales,
						defaultLocale: currentDefaultLocale
					});
					if (appResult.kind === "response-sent") return true;
					if (appResult.kind === "render") {
						pageProps = appResult.pageProps;
						renderProps = appResult.renderProps;
						if (requestPreviewData !== false) renderProps.__N_PREVIEW = true;
					}
					return false;
				}
				if (typeof pageModule.getServerSideProps === "function" && !isFallbackRender) {
					if (await loadAppInitialProps()) return;
					renderProps = {
						...renderProps,
						__N_SSP: true
					};
					const headersBeforeGSSP = new Set(Object.keys(res.getHeaders()));
					const previewData = requestPreviewData;
					const previewContext = previewData === false ? {} : {
						draftMode: true,
						preview: true,
						previewData
					};
					const context = {
						params: userFacingParams,
						req,
						res,
						query,
						resolvedUrl: gsspResolvedUrl,
						locale: locale ?? currentDefaultLocale,
						locales: i18nConfig?.locales,
						defaultLocale: currentDefaultLocale,
						...previewContext
					};
					const result = await tracePagesData("getServerSideProps", route.pattern, () => pageModule.getServerSideProps(context));
					if (res.writableEnded) return;
					if (result && "props" in result) {
						pageProps = mergePagesDataProps(renderProps.pageProps, await Promise.resolve(result.props));
						renderProps = {
							...renderProps,
							pageProps
						};
					}
					if (result && "redirect" in result) {
						writeGsspRedirect(res, result.redirect, isDataReq, renderProps, {
							basePath,
							method: "getServerSideProps",
							routeUrl: url
						});
						return;
					}
					if (result && "notFound" in result && result.notFound) {
						applyDevPagesPreviewResponse(res, requestPreview);
						if (isDataReq) {
							const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
							stripDevPagesNotFoundFramingHeaders(res);
							if (!res.hasHeader("Content-Type")) res.setHeader("Content-Type", "application/json");
							if (!res.getHeader("Cache-Control")) res.setHeader("Cache-Control", NEVER_CACHE_CONTROL);
							if (deploymentId && !res.hasHeader("x-nextjs-deployment-id")) res.setHeader(NEXTJS_DEPLOYMENT_ID_HEADER, deploymentId);
							res.writeHead(404);
							res.end("{\"notFound\":true}");
							return;
						}
						if (!res.getHeader("Cache-Control")) res.setHeader("Cache-Control", NEVER_CACHE_CONTROL);
						await renderErrorPage(server, runner, req, res, url, pagesDir, 404, routerShim.wrapWithRouterContext, void 0, void 0, reactStrictMode, {
							...errorPageContext,
							notFoundSrcPage: patternToNextFormat(route.pattern),
							cacheControl: requestPreview.data === false && !requestPreview.shouldClear ? DEV_PAGES_CACHE_CONTROL : PAGES_PREVIEW_CACHE_CONTROL
						});
						return;
					}
					if (result && "props" in result) isSerializableProps(patternToNextFormat(route.pattern), "getServerSideProps", pageProps);
					if (!statusCode && res.statusCode !== 200) statusCode = res.statusCode;
					const headersAfterGSSP = res.getHeaders();
					for (const [key, val] of Object.entries(headersAfterGSSP)) {
						if (headersBeforeGSSP.has(key) || val == null) continue;
						res.removeHeader(key);
						if (Array.isArray(val)) gsspExtraHeaders[key] = val.map(String);
						else gsspExtraHeaders[key] = String(val);
					}
					if (!Object.keys(gsspExtraHeaders).some((k) => k.toLowerCase() === "cache-control")) gsspExtraHeaders["Cache-Control"] = NEVER_CACHE_CONTROL;
				}
				const responseHeaders = typeof res.getHeaders === "function" ? res.getHeaders() : void 0;
				const scriptNonce = getScriptNonceFromNodeHeaderSources(req.headers, responseHeaders);
				if (typeof pageModule.getStaticProps === "function" && !isFallbackRender) {
					isOnDemandRevalidate = isOnDemandRevalidateRequest(req.headers[PRERENDER_REVALIDATE_HEADER]);
					if (isOnDemandRevalidate && req.headers["x-prerender-revalidate-if-generated"] !== void 0) {
						res.writeHead(404, { [NEXTJS_CACHE_HEADER]: "REVALIDATED" });
						res.end("This page could not be found");
						return;
					}
					const previewData = requestPreviewData;
					const previewContext = previewData === false ? {} : {
						draftMode: true,
						preview: true,
						previewData
					};
					const context = {
						params: userFacingParams,
						locale: locale ?? currentDefaultLocale,
						locales: i18nConfig?.locales,
						defaultLocale: currentDefaultLocale,
						revalidateReason: isOnDemandRevalidate ? "on-demand" : "stale",
						...previewContext
					};
					if (await loadAppInitialProps()) return;
					const result = await tracePagesData("getStaticProps", route.pattern, () => pageModule.getStaticProps(context));
					const routePattern = patternToNextFormat(route.pattern);
					assertPages404DoesNotReturnNotFound(routePattern, result);
					if (result) staticPropsRevalidateSeconds = resolvePagesRevalidateSeconds(result, routePattern);
					if (result && "props" in result) {
						pageProps = mergePagesDataProps(renderProps.pageProps, await Promise.resolve(result.props));
						renderProps = {
							...renderProps,
							pageProps
						};
					}
					if (result && "redirect" in result) {
						if (previewData === false) resolvePagesRedirect(result.redirect, {
							method: "getStaticProps",
							routeUrl: url,
							sanitizeDestination
						});
						applyDevPagesCacheHeaders(res, isOnDemandRevalidate ? "REVALIDATED" : "HIT", buildDevPagesTerminalCacheControl(staticPropsRevalidateSeconds, expireTime));
						writeGsspRedirect(res, result.redirect, isDataReq, renderProps, {
							basePath,
							method: "getStaticProps",
							routeUrl: url
						});
						return;
					}
					if (result && "notFound" in result && result.notFound) {
						applyDevPagesCacheHeaders(res, isOnDemandRevalidate ? "REVALIDATED" : "HIT", isDataReq ? buildDevPagesTerminalCacheControl(staticPropsRevalidateSeconds, expireTime) : DEV_PAGES_CACHE_CONTROL);
						applyDevPagesPreviewResponse(res, requestPreview);
						if (isDataReq) {
							const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
							const notFoundHeaders = { "Content-Type": "application/json" };
							if (deploymentId) notFoundHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
							res.writeHead(404, notFoundHeaders);
							res.end("{\"notFound\":true}");
							return;
						}
						await renderErrorPage(server, runner, req, res, url, pagesDir, 404, routerShim.wrapWithRouterContext, void 0, void 0, reactStrictMode, {
							...errorPageContext,
							notFoundSrcPage: patternToNextFormat(route.pattern)
						});
						return;
					}
					if (result && "props" in result) isSerializableProps(routePattern, "getStaticProps", pageProps);
				}
				if (typeof pageModule.getServerSideProps !== "function" && typeof pageModule.getStaticProps !== "function" && hasAppGetInitialProps) {
					if (await loadAppInitialProps()) return;
				}
				if (typeof pageModule.getServerSideProps !== "function" && typeof pageModule.getStaticProps !== "function" && !hasAppGetInitialProps) {
					const initialProps = await loadPagesGetInitialProps(PageComponent, {
						req,
						res,
						pathname: patternToNextFormat(route.pattern),
						query,
						asPath: requestAsPath,
						locale: locale ?? currentDefaultLocale,
						locales: i18nConfig?.locales,
						defaultLocale: currentDefaultLocale
					});
					if (res.headersSent || res.writableEnded) return;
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
				if (isDataReq && route.pattern !== "/500") {
					const dataHeaders = { "Content-Type": "application/json" };
					if (typeof pageModule.getStaticProps === "function") {
						dataHeaders["Cache-Control"] = DEV_PAGES_CACHE_CONTROL;
						dataHeaders[NEXTJS_CACHE_HEADER] = isOnDemandRevalidate ? "REVALIDATED" : "HIT";
					}
					if ((statusCode ?? 200) === 200) dataHeaders["x-nextjs-matched-path"] = `${locale ? `/${locale}` : ""}${patternToNextFormat(route.pattern)}`;
					if (gsspExtraHeaders) for (const [k, v] of Object.entries(gsspExtraHeaders)) dataHeaders[k] = v;
					dataHeaders["Cache-Control"] = DEV_PAGES_CACHE_CONTROL;
					applyDevPagesPreviewHeaders(dataHeaders, requestPreview);
					if (patternToNextFormat(route.pattern) !== "/_error") {
						const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
						if (deploymentId) dataHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
					}
					res.writeHead(statusCode ?? 200, dataHeaders);
					res.end(JSON.stringify(renderProps));
					_renderEnd = now();
					return;
				}
				const createElement = React.createElement;
				let element;
				const wrapWithRouterContext = routerShim.wrapWithRouterContext;
				if (AppComponent) element = createElement(AppComponent, {
					...renderProps,
					Component: PageComponent,
					router: routerShim.default
				});
				else element = createElement(PageComponent, pageProps);
				if (wrapWithRouterContext) element = wrapWithRouterContext(element);
				const headShim = await importModule(runner, "next/head");
				if (typeof headShim.resetSSRHead === "function") headShim.resetSSRHead();
				const dynamicShim = await importModule(runner, "next/dynamic");
				if (typeof dynamicShim.flushPreloads === "function") await dynamicShim.flushPreloads();
				const nonceAttr = createNonceAttribute(scriptNonce);
				let fontHeadHTML = "";
				const appAssetPath = AppComponent ? appFilePath : null;
				const assetHeadHTML = await collectPagesDevInitialStylesheetHeadHTML(server, runner, [appAssetPath, route.filePath], nonceAttr);
				const allFontStyles = [];
				const allFontPreloads = [];
				try {
					const fontGoogle = await importModule(runner, "next/font/google");
					if (typeof fontGoogle.getSSRFontLinks === "function") {
						const fontUrls = fontGoogle.getSSRFontLinks();
						for (const fontUrl of fontUrls) {
							const safeFontUrl = fontUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
							fontHeadHTML += `<link rel="stylesheet"${nonceAttr} href="${safeFontUrl}" />\n  `;
						}
					}
					if (typeof fontGoogle.getSSRFontStyles === "function") allFontStyles.push(...fontGoogle.getSSRFontStyles());
					if (typeof fontGoogle.getSSRFontPreloads === "function") allFontPreloads.push(...fontGoogle.getSSRFontPreloads());
				} catch {}
				try {
					const fontLocal = await importModule(runner, "next/font/local");
					if (typeof fontLocal.getSSRFontStyles === "function") allFontStyles.push(...fontLocal.getSSRFontStyles());
					if (typeof fontLocal.getSSRFontPreloads === "function") allFontPreloads.push(...fontLocal.getSSRFontPreloads());
				} catch {}
				for (const { href, type } of allFontPreloads) {
					const safeHref = href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
					const safeType = type.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
					fontHeadHTML += `<link rel="preload"${nonceAttr} href="${safeHref}" as="font" type="${safeType}" crossorigin="anonymous" />\n  `;
				}
				if (allFontStyles.length > 0) fontHeadHTML += `<style data-vinext-fonts${nonceAttr}>${allFontStyles.join("\n")}</style>\n  `;
				const viteRoot = server.config.root;
				const viteBase = server.config.base;
				const pageModuleUrl = createPagesDevModuleUrl(viteRoot, route.filePath, viteBase);
				const pageModuleSource = createPagesDevModuleUrl(viteRoot, route.filePath, "/");
				const appModuleUrl = appAssetPath ? createPagesDevModuleUrl(viteRoot, appAssetPath, viteBase) : null;
				const appModuleSource = appAssetPath ? createPagesDevModuleUrl(viteRoot, appAssetPath, "/") : null;
				const serializedPagesNextData = {
					...pagesNextData,
					__vinext: {
						...pagesNextData.__vinext,
						pageModuleUrl,
						appModuleUrl,
						hasMiddleware,
						routeUrl: requestAsPath,
						clientMiddlewareMatcher
					}
				};
				const hydrationScript = createPagesDevHydrationScript({
					appModuleSource,
					pageModuleSource,
					pageLoaders,
					reactStrictMode: reactStrictMode === true,
					replaceFallbackRoute: true,
					scriptNonce
				});
				const allScripts = `${`<script id="__NEXT_DATA__" type="application/json"${nonceAttr}>${safeJsonStringify({
					props: renderProps,
					page: patternToNextFormat(route.pattern),
					query: isFallbackRender ? {} : params,
					buildId,
					isFallback: isFallbackRender,
					locale: locale ?? currentDefaultLocale,
					locales: i18nConfig?.locales,
					defaultLocale: currentDefaultLocale,
					domainLocales,
					...serializedPagesNextData
				})}<\/script>`}\n  ${createInlineScriptTag(`window.__VINEXT_PAGE_PATTERNS__=${safeJsonStringify(pagePatterns)}`, scriptNonce)}\n  ${hydrationScript}`;
				const extraHeaders = {
					...gsspExtraHeaders,
					"Cache-Control": DEV_PAGES_CACHE_CONTROL
				};
				if (typeof pageModule.getStaticProps === "function") {
					extraHeaders["Cache-Control"] = DEV_PAGES_CACHE_CONTROL;
					extraHeaders[NEXTJS_CACHE_HEADER] = isFallbackRender ? "MISS" : isOnDemandRevalidate ? "REVALIDATED" : "HIT";
				}
				applyDevPagesPreviewHeaders(extraHeaders, requestPreview);
				if (allFontPreloads.length > 0) extraHeaders["Link"] = allFontPreloads.map((p) => `<${p.href}>; rel=preload; as=font; type=${p.type}; crossorigin`).join(", ");
				await streamPageToResponse(route.pattern, res, withScriptNonce(element, scriptNonce), {
					url,
					server,
					runner,
					fontHeadHTML,
					assetHeadHTML,
					scripts: allScripts,
					DocumentComponent,
					statusCode,
					extraHeaders,
					scriptNonce,
					documentContext: {
						pathname: patternToNextFormat(route.pattern),
						query,
						asPath: requestAsPath,
						...pagesNextData.autoExport === true ? {} : {
							req,
							res
						}
					},
					enhancePageElement: (renderPageOpts) => {
						let FinalApp = AppComponent;
						let FinalComp = PageComponent;
						if (renderPageOpts && typeof renderPageOpts.enhanceApp === "function" && FinalApp) FinalApp = renderPageOpts.enhanceApp(FinalApp);
						if (renderPageOpts && typeof renderPageOpts.enhanceComponent === "function") FinalComp = renderPageOpts.enhanceComponent(FinalComp);
						let enhancedElement;
						if (FinalApp) enhancedElement = createElement(FinalApp, {
							...renderProps,
							Component: FinalComp,
							router: routerShim.default
						});
						else enhancedElement = createElement(FinalComp, pageProps);
						if (wrapWithRouterContext) enhancedElement = wrapWithRouterContext(enhancedElement);
						return enhancedElement;
					},
					getHeadHTML: () => typeof headShim.getSSRHeadHTML === "function" ? headShim.getSSRHeadHTML() : "",
					getTailHeadHTML: () => getClientTraceMetadataHTML(clientTraceMetadata),
					setDocumentInitialHead: typeof headShim.setDocumentInitialHead === "function" ? headShim.setDocumentInitialHead : void 0,
					crossOrigin,
					bufferBodyBeforeHeaders: true
				});
				_renderEnd = now();
				if (typeof routerShim.setSSRContext === "function") routerShim.setSSRContext(null);
			} catch (e) {
				logRequestError(e);
				await reportRequestError(e, {
					path: url,
					method: req.method ?? "GET",
					headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !k.startsWith(":")))
				}, {
					routerKind: "Pages Router",
					routePath: route.pattern,
					routeType: "render",
					revalidateReason: isOnDemandRevalidateRequest(Array.isArray(req.headers["x-prerender-revalidate"]) ? req.headers["x-prerender-revalidate"]?.[0] : req.headers["x-prerender-revalidate"]) ? "on-demand" : isStaticPropsRender ? "stale" : void 0
				});
				try {
					await renderErrorPage(server, runner, req, res, url, pagesDir, 500, void 0, matcher, e instanceof Error ? e : new Error(String(e)), reactStrictMode, errorPageContext);
				} catch (fallbackErr) {
					res.statusCode = 500;
					res.end(`Internal Server Error: ${fallbackErr.message}`);
				}
			}
		});
	};
}
/**
* Render a custom error page (404.tsx, 500.tsx, or _error.tsx).
*
* Next.js resolution order:
* - 404: pages/404.tsx -> pages/_error.tsx -> default
* - 500: pages/500.tsx -> pages/_error.tsx -> default
* - other: pages/_error.tsx -> default
*/
async function renderErrorPage(server, runner, req, res, url, pagesDir, statusCode, wrapWithRouterContext, fileMatcher, err, reactStrictMode = false, context = { basePath: "" }) {
	attachPagesRequestCookies(req);
	const matcher = fileMatcher ?? createValidFileMatcher();
	const candidates = statusCode === 404 ? ["404", "_error"] : ["_error"];
	for (const candidate of candidates) {
		let errorRouterShim = null;
		let candidateLoaded = false;
		let errorAssetPath = null;
		try {
			errorAssetPath = findFileWithExts(pagesDir, candidate, matcher);
			if (!errorAssetPath && candidate !== "_error") continue;
			const errorPage = candidate === "_error" ? "/_error" : `/${candidate}`;
			const { errorModule, AppComponent, appAssetPath, DocumentComponent } = await traceFindPageComponents(errorPage, async () => {
				const errorModule = await importModule(runner, errorAssetPath ?? "next/error");
				const appAssetPath = findFileWithExts(pagesDir, "_app", matcher);
				const appModule = appAssetPath ? await importModule(runner, appAssetPath) : null;
				const docFilePath = findFileWithExts(pagesDir, "_document", matcher);
				const docModule = docFilePath ? await importModule(runner, docFilePath) : null;
				return {
					errorModule,
					AppComponent: appModule?.default ?? null,
					appAssetPath,
					DocumentComponent: docModule?.default ?? null
				};
			});
			candidateLoaded = true;
			const ErrorComponent = errorModule.default;
			if (!ErrorComponent) continue;
			const createElement = React.createElement;
			res.statusCode = statusCode;
			const renderUrl = errorPage !== "/_error" && typeof errorModule.getStaticProps === "function" ? resolvePagesStatusPageRenderPath(errorPage, context.trailingSlash === true, context.requestPathname ?? url.split("?")[0]) : url;
			const errorRouter = {
				pathname: errorPage,
				query: parseQueryString(renderUrl),
				asPath: renderUrl
			};
			try {
				errorRouterShim = await importModule(runner, "next/router");
				if (typeof errorRouterShim.setSSRContext === "function") errorRouterShim.setSSRContext({
					...errorRouter,
					navigationIsReady: true
				});
			} catch {}
			const serverRouter = errorRouterShim?.default ?? errorRouter;
			const wrapFn = wrapWithRouterContext ?? errorRouterShim?.wrapWithRouterContext;
			const initialErrorProps = await loadPagesGetInitialProps(ErrorComponent, {
				req,
				res,
				err,
				pathname: errorPage,
				query: errorRouter.query,
				asPath: renderUrl
			});
			if (res.headersSent || res.writableEnded) return;
			let errorProps = {
				...initialErrorProps,
				statusCode
			};
			if (typeof errorModule.getStaticProps === "function") {
				const isOnDemandRevalidate = isOnDemandRevalidateRequest(req.headers[PRERENDER_REVALIDATE_HEADER]);
				const staticResult = await tracePagesData("getStaticProps", errorPage, () => errorModule.getStaticProps({
					locale: context.locale,
					locales: context.locales,
					defaultLocale: context.defaultLocale,
					revalidateReason: isOnDemandRevalidate ? "on-demand" : "stale"
				}));
				assertPages404DoesNotReturnNotFound(errorPage, staticResult);
				if (staticResult?.redirect) {
					applyDevPagesCacheHeaders(res, isOnDemandRevalidate ? "REVALIDATED" : "HIT", NEVER_CACHE_CONTROL);
					writeGsspRedirect(res, staticResult.redirect, false, { pageProps: errorProps }, {
						basePath: context.basePath,
						method: "getStaticProps",
						routeUrl: renderUrl
					});
					return;
				}
				if (staticResult?.props !== void 0) {
					const staticProps = await Promise.resolve(staticResult.props);
					isSerializableProps(errorPage, "getStaticProps", staticProps);
					errorProps = mergePagesDataProps(errorProps, staticProps);
				}
				if (staticResult) resolvePagesRevalidateSeconds(staticResult, errorPage);
				applyDevPagesCacheHeaders(res, isOnDemandRevalidate ? "REVALIDATED" : "HIT");
			}
			let renderProps;
			if (AppComponent && hasPagesGetInitialProps(AppComponent)) {
				const appInitialProps = await loadPagesGetInitialProps(AppComponent, {
					AppTree: (appTreeProps) => {
						const appTree = createElement(AppComponent, {
							...appTreeProps,
							Component: ErrorComponent,
							router: serverRouter
						});
						return wrapFn ? wrapFn(appTree) : appTree;
					},
					Component: ErrorComponent,
					router: serverRouter,
					ctx: {
						req,
						res,
						err,
						pathname: errorPage,
						query: errorRouter.query,
						asPath: renderUrl
					}
				});
				if (res.headersSent || res.writableEnded) return;
				const appRenderProps = appInitialProps ?? {};
				renderProps = Object.hasOwn(appRenderProps, "pageProps") ? {
					...appRenderProps,
					pageProps: mergePagesDataProps(appRenderProps.pageProps, errorProps)
				} : appRenderProps;
			} else renderProps = { pageProps: errorProps };
			const createErrorElement = (FinalApp, FinalComponent) => {
				let errorElement = FinalApp ? createElement(FinalApp, {
					...renderProps,
					Component: FinalComponent,
					router: serverRouter
				}) : createElement(FinalComponent, errorProps);
				if (wrapFn) errorElement = wrapFn(errorElement);
				return errorElement;
			};
			const element = createErrorElement(AppComponent, ErrorComponent);
			const headShim = await importModule(runner, "next/head");
			if (typeof headShim.resetSSRHead === "function") headShim.resetSSRHead();
			const responseHeaders = typeof res.getHeaders === "function" ? res.getHeaders() : void 0;
			const scriptNonce = getScriptNonceFromNodeHeaderSources(req.headers, responseHeaders);
			const nonceAttr = createNonceAttribute(scriptNonce);
			const assetHeadHTML = await collectPagesDevInitialStylesheetHeadHTML(server, runner, [appAssetPath, errorAssetPath], nonceAttr);
			const errorModuleUrl = errorAssetPath ? createPagesDevModuleUrl(server.config.root, errorAssetPath, server.config.base) : null;
			const errorModuleSource = errorAssetPath ? createPagesDevModuleUrl(server.config.root, errorAssetPath, "/") : "next/error";
			const appModuleUrl = appAssetPath ? createPagesDevModuleUrl(server.config.root, appAssetPath, server.config.base) : null;
			const appModuleSource = appAssetPath ? createPagesDevModuleUrl(server.config.root, appAssetPath, "/") : null;
			const errorScripts = `${`<script id="__NEXT_DATA__" type="application/json"${nonceAttr}>${safeJsonStringify({
				props: renderProps,
				page: errorPage,
				query: parseQueryString(renderUrl),
				buildId: context.buildId ?? process.env.__VINEXT_BUILD_ID ?? "development",
				isFallback: false,
				locale: context.locale,
				locales: context.locales,
				defaultLocale: context.defaultLocale,
				notFoundSrcPage: context.notFoundSrcPage,
				__vinext: {
					pageModuleUrl: errorModuleUrl ?? void 0,
					appModuleUrl: appModuleUrl ?? void 0,
					hasMiddleware: context.hasMiddleware,
					clientMiddlewareMatcher: context.clientMiddlewareMatcher
				}
			})}<\/script>`}\n${createPagesDevHydrationScript({
				appModuleSource,
				forceRouterReady: true,
				normalizePageProps: false,
				pageModuleSource: errorModuleSource,
				pageLoaders: context.pageLoaders,
				reactStrictMode: reactStrictMode === true,
				scriptNonce,
				setPagePatternsFromNextData: true
			})}`;
			if (statusCode === 404) stripDevPagesNotFoundFramingHeaders(res);
			if (DocumentComponent) await streamPageToResponse(errorPage, res, element, {
				url,
				server,
				runner,
				fontHeadHTML: "",
				assetHeadHTML,
				scripts: errorScripts,
				DocumentComponent,
				statusCode,
				documentContext: {
					err,
					pathname: errorPage,
					query: parseQueryString(renderUrl),
					asPath: renderUrl,
					req,
					res
				},
				enhancePageElement: (renderPageOpts) => {
					let FinalApp = AppComponent;
					let FinalComponent = ErrorComponent;
					if (renderPageOpts.enhanceApp && FinalApp) FinalApp = renderPageOpts.enhanceApp(FinalApp);
					if (renderPageOpts.enhanceComponent) FinalComponent = renderPageOpts.enhanceComponent(FinalComponent);
					return createErrorElement(FinalApp, FinalComponent);
				},
				getHeadHTML: () => typeof headShim.getSSRHeadHTML === "function" ? headShim.getSSRHeadHTML() : "",
				getTailHeadHTML: () => getClientTraceMetadataHTML(context.clientTraceMetadata),
				setDocumentInitialHead: typeof headShim.setDocumentInitialHead === "function" ? headShim.setDocumentInitialHead : void 0,
				crossOrigin: context.crossOrigin,
				preserveExistingContentType: statusCode === 404,
				extraHeaders: context.cacheControl ? { "Cache-Control": context.cacheControl } : void 0
			});
			else {
				const bodyHtml = await tracePagesDocument(errorPage, () => renderToStringAsync(element));
				const traceMetaHTML = getClientTraceMetadataHTML(context.clientTraceMetadata);
				const protectedAssetMarker = `data-vinext-document-asset-props-protected-${randomUUID()}`;
				const protectAssetTags = (assetHtml) => markDocumentAssetPropsProtectedTags(assetHtml, protectedAssetMarker);
				const protectedErrorScripts = protectAssetTags(applyDocumentAssetProps(errorScripts, {}, { configuredCrossOrigin: context.crossOrigin }));
				const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${assetHeadHTML}
  ${traceMetaHTML}
</head>
<body>
  <div id="__next">${protectAssetTags(bodyHtml)}</div>
  ${protectedErrorScripts}
</body>
</html>`;
				const transformedHtml = stripDocumentAssetPropsProtectionMarkers(applyDocumentAssetProps(await server.transformIndexHtml(toHtmlTransformPath(url), html), {}, {
					configuredCrossOrigin: context.crossOrigin,
					protectedAssetMarker
				}), protectedAssetMarker);
				if (context.cacheControl) res.setHeader("Cache-Control", context.cacheControl);
				res.writeHead(statusCode, statusCode === 404 && res.hasHeader("Content-Type") ? void 0 : { "Content-Type": "text/html; charset=utf-8" });
				res.end(transformedHtml);
			}
			return;
		} catch (error) {
			if (res.headersSent || res.writableEnded) return;
			if (errorAssetPath || candidateLoaded) throw error;
			continue;
		} finally {
			if (typeof errorRouterShim?.setSSRContext === "function") errorRouterShim.setSSRContext(null);
		}
	}
	if (statusCode === 404) {
		const defaultResponse = buildDefaultPagesNotFoundResponse();
		const headers = {};
		defaultResponse.headers.forEach((value, key) => {
			headers[key] = value;
		});
		if (context.cacheControl) headers["cache-control"] = context.cacheControl;
		res.writeHead(defaultResponse.status, headers);
		res.end(await defaultResponse.text());
		return;
	}
	res.writeHead(statusCode, { "Content-Type": "text/plain" });
	res.end(`${statusCode} - Internal Server Error`);
}
//#endregion
export { createSSRHandler, extractLocaleFromUrl };
