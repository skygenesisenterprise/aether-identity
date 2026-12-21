import { isBotUserAgent } from "../utils/html-limited-bots.js";
import { NEXTJS_CACHE_HEADER, VINEXT_PRERENDER_CACHE_LIFE_HEADER, VINEXT_REVALIDATED_CACHE_TAG_HEADER } from "./headers.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { reportRequestError } from "./instrumentation.js";
import { logRequestError } from "./request-error-log.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { markRouteCacheabilityExplicitResponsePolicy } from "../shims/cacheability-classification.js";
import { BROWSER_REVALIDATE_CACHE_CONTROL, NEVER_CACHE_CONTROL, NO_STORE_CACHE_CONTROL, applyCdnResponseHeaders, hasCdnResponsePolicy, shouldUseNextDeployCacheControl } from "./cache-control.js";
import { buildMissIsrCacheControl } from "./isr-decision.js";
import { isrCacheControl } from "./isr-cache.js";
import { fnv1a52 } from "../utils/hash.js";
import { appendAssetDeploymentIdQuery } from "../utils/deployment-id.js";
import { withScriptNonce } from "../shims/script-nonce-context.js";
import { createNonceAttribute, escapeHtmlAttr } from "./html.js";
import { createDocumentPlaceholderToken, withDocumentPlaceholders } from "../shims/document-placeholders.js";
import { applyDocumentAssetProps, extractDocumentAssetProps } from "./pages-document-asset-props.js";
import { spliceDocumentHeadClose, spliceDocumentHeadOpen, spliceDocumentScripts, splitDocumentAtMain } from "./pages-document-splice.js";
import { getClientTraceMetadataHTML } from "./client-trace-metadata.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { pagesPathCacheTag } from "./pages-cache-tag.js";
import { applyPrerenderCacheLifeHeader } from "./prerender-cache-life-header.js";
import { readStreamAsText } from "../utils/text-stream.js";
import { loadUserDocumentInitialProps, runDocumentRenderPage } from "./pages-document-initial-props.js";
import { callDocumentGetInitialProps } from "./document-initial-head.js";
import { isPageNotModified } from "./http-conditional.js";
import React from "react";
//#region src/server/pages-page-response.ts
/**
* Returns true when the User-Agent belongs to a bot or crawler that cannot
* reliably consume a streamed HTML response.
*/
function isPagesStreamingBot(userAgent) {
	return isBotUserAgent(userAgent);
}
function generatePagesETag(payload) {
	return "\"" + fnv1a52(payload).toString(36) + payload.length.toString(36) + "\"";
}
/**
* Whether a render answers a matching If-None-Match with a 304. Next.js stores
* the page before it evaluates the ETag, so when the CDN adapter stores the
* completed response, the render returns the page and the adapter sends the 304.
* A page whose status carries no body has nothing to store.
*/
function rendersPagesNotModified(status) {
	return status === 204 || status === 205 || status === 304 || getCdnCacheAdapter().deferNotModifiedResponse?.() !== true;
}
/**
* Hand the revalidate getStaticProps returned to build/prerender.ts, which
* records it in vinext-prerender.json like Next.js's `initialRevalidateSeconds`.
* The CDN adapter may rewrite Cache-Control, so the build cannot read it there.
* Only build-time renders carry this header.
*/
function applyPagesPrerenderRevalidateHeader(headers, revalidateSeconds) {
	if (typeof process === "undefined" || process.env?.VINEXT_PRERENDER !== "1") return;
	headers.delete(VINEXT_PRERENDER_CACHE_LIFE_HEADER);
	if (typeof revalidateSeconds === "number") applyPrerenderCacheLifeHeader(headers, { revalidate: revalidateSeconds });
}
function buildPagesFontHeadHtml(fontLinks, fontPreloads, fontStyles, scriptNonce) {
	let html = "";
	const nonceAttr = createNonceAttribute(scriptNonce);
	for (const link of fontLinks) html += `<link rel="stylesheet"${nonceAttr} href="${escapeHtmlAttr(appendAssetDeploymentIdQuery(link))}" />\n  `;
	for (const preload of fontPreloads) html += `<link rel="preload"${nonceAttr} href="${escapeHtmlAttr(preload.href)}" as="font" type="${escapeHtmlAttr(preload.type)}" crossorigin="anonymous" />\n  `;
	if (fontStyles.length > 0) html += `<style data-vinext-fonts${nonceAttr}>${fontStyles.join("\n")}</style>\n  `;
	return html;
}
function buildPagesNextDataScript(options) {
	const nextDataPayload = {
		props: options.props ?? { pageProps: options.pageProps },
		page: options.routePattern,
		query: options.isFallback === true ? {} : options.params,
		buildId: options.buildId,
		isFallback: options.isFallback === true
	};
	if (options.nextData) {
		for (const [key, value] of Object.entries(options.nextData)) if (value !== void 0) nextDataPayload[key] = value;
	}
	if (options.i18n.locales) {
		nextDataPayload.locale = options.i18n.locale;
		nextDataPayload.locales = options.i18n.locales;
		nextDataPayload.defaultLocale = options.i18n.defaultLocale;
		nextDataPayload.domainLocales = options.i18n.domainLocales;
	}
	if (options.vinext) nextDataPayload.__vinext = {
		...options.nextData?.__vinext,
		...options.vinext
	};
	return `<script id="__NEXT_DATA__" type="application/json"${createNonceAttribute(options.scriptNonce)}>${options.safeJsonStringify(nextDataPayload)}<\/script>`;
}
async function buildPagesShellHtml(fontHeadHTML, nextDataScript, options) {
	if (options.DocumentComponent) {
		const docProps = options.resolvedDocProps ?? await loadUserDocumentInitialProps(options.DocumentComponent);
		const docElement = docProps ? React.createElement(options.DocumentComponent, docProps) : React.createElement(options.DocumentComponent);
		const token = createDocumentPlaceholderToken();
		const renderedDocument = extractDocumentAssetProps(await options.renderDocumentToString(withDocumentPlaceholders(docElement, token)), token);
		let html = renderedDocument.html;
		const generatedAssetTags = applyDocumentAssetProps(options.assetTags, renderedDocument.props, {
			configuredCrossOrigin: options.crossOrigin,
			scriptOwner: options.disableOptimizedLoading ? "next-script" : "head"
		});
		const generatedNextDataScript = applyDocumentAssetProps(nextDataScript, renderedDocument.props, { configuredCrossOrigin: options.crossOrigin });
		html = spliceDocumentHeadOpen(html, token, options.ssrHeadHTML);
		html = spliceDocumentHeadClose(html, token, generatedAssetTags || fontHeadHTML || options.tailHeadHTML ? `  ${fontHeadHTML}\n  ${generatedAssetTags}\n  ${options.tailHeadHTML}\n` : "");
		html = spliceDocumentScripts(html, token, generatedNextDataScript);
		return splitDocumentAtMain(html, token);
	}
	const generatedAssetTags = applyDocumentAssetProps(options.assetTags, {}, { configuredCrossOrigin: options.crossOrigin });
	const generatedNextDataScript = applyDocumentAssetProps(nextDataScript, {}, { configuredCrossOrigin: options.crossOrigin });
	return {
		prefix: `<!DOCTYPE html>
<html>
<head>
  ${options.ssrHeadHTML}${fontHeadHTML}\n  ${generatedAssetTags}\n  ${options.tailHeadHTML}\n</head>
<body>
  <div id="__next">`,
		suffix: `</div>\n  ${generatedNextDataScript}\n</body>\n</html>`
	};
}
async function buildPagesCompositeStream(bodyStream, shellPrefix, shellSuffix) {
	const encoder = new TextEncoder();
	return new ReadableStream({ async start(controller) {
		controller.enqueue(encoder.encode(shellPrefix));
		const reader = bodyStream.getReader();
		try {
			for (;;) {
				const chunk = await reader.read();
				if (chunk.done) break;
				controller.enqueue(chunk.value);
			}
		} finally {
			reader.releaseLock();
		}
		controller.enqueue(encoder.encode(shellSuffix));
		controller.close();
	} });
}
async function reportPagesIsrCacheWriteError(error, cacheKey, routePattern) {
	logRequestError(`[vinext] Pages ISR cache write failed for ${cacheKey}:`, error);
	try {
		await reportRequestError(error, {
			path: cacheKey,
			method: "GET",
			headers: {}
		}, {
			routerKind: "Pages Router",
			routePath: routePattern,
			routeType: "render",
			revalidateReason: void 0
		});
	} catch {}
}
async function writePagesIsrCache(options) {
	const bodyHtml = await readStreamAsText(options.stream);
	await options.setCache(options.cacheKey, {
		kind: "PAGES",
		html: options.shellPrefix + bodyHtml + options.shellSuffix,
		pageData: options.pageData,
		headers: void 0,
		status: options.status
	}, { cacheControl: isrCacheControl(options.revalidateSeconds, { expireSeconds: options.expireSeconds }) });
}
function schedulePagesIsrCacheWrite(options) {
	const cacheWritePromise = writePagesIsrCache(options).catch((error) => reportPagesIsrCacheWriteError(error, options.cacheKey, options.routePattern));
	getRequestExecutionContext()?.waitUntil(cacheWritePromise);
}
function applyGsspHeaders(headers, gsspRes, statusCode) {
	if (!gsspRes) return statusCode ?? 200;
	const gsspHeaders = gsspRes.getHeaders();
	for (const key of Object.keys(gsspHeaders)) {
		const value = gsspHeaders[key];
		if (key.toLowerCase() === "set-cookie" && Array.isArray(value)) {
			for (const cookie of value) headers.append("set-cookie", String(cookie));
			continue;
		}
		if (Array.isArray(value)) {
			headers.set(key, value.join(", "));
			continue;
		}
		if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") headers.set(key, String(value));
	}
	if (!headers.has("Content-Type")) headers.set("Content-Type", "text/html; charset=utf-8");
	return statusCode ?? gsspRes.statusCode;
}
async function renderPagesPageResponse(options) {
	const renderProps = options.props ?? { pageProps: options.pageProps };
	options.resetSSRHead?.();
	await options.flushPreloads?.();
	const fontHeadHTML = buildPagesFontHeadHtml(options.getFontLinks(), options.fontPreloads, options.getFontStyles(), options.scriptNonce);
	const nextDataScript = buildPagesNextDataScript({
		buildId: options.buildId,
		i18n: options.i18n,
		isFallback: options.isFallback,
		pageProps: options.pageProps,
		props: renderProps,
		params: options.params,
		routePattern: options.routePattern,
		safeJsonStringify: options.safeJsonStringify,
		scriptNonce: options.scriptNonce,
		nextData: options.nextData,
		vinext: options.vinext
	});
	const documentResult = await (options.traceDocument ?? ((callback) => callback()))(async () => {
		const documentRenderPage = await runDocumentRenderPage({
			DocumentComponent: options.DocumentComponent,
			enhancePageElement: options.enhancePageElement,
			renderToReadableStream: options.renderToReadableStream,
			renderStylesToString: async (element) => readStreamAsText(await options.renderToReadableStream(element)),
			scriptNonce: options.scriptNonce,
			initialStylesheetHrefs: options.initialStylesheetHrefs,
			context: {
				err: options.err,
				req: options.documentReqRes?.req,
				res: options.documentReqRes?.res,
				pathname: options.routePattern,
				query: options.query ?? options.params,
				asPath: options.routeUrl
			}
		});
		if (!options.isStaticPropsRoute && options.documentReqRes?.res.headersSent && options.documentReqRes.responsePromise) return {
			documentRenderPage,
			responseSent: true
		};
		let bodyStream;
		if (documentRenderPage.status === "rendered") bodyStream = new ReadableStream({ start(controller) {
			controller.enqueue(new TextEncoder().encode(documentRenderPage.bodyHtml));
			controller.close();
		} });
		else {
			const pageElement = withScriptNonce(React.createElement(React.Fragment, null, options.createPageElement(renderProps)), options.scriptNonce, options.initialStylesheetHrefs);
			bodyStream = await options.renderToReadableStream(pageElement);
		}
		if (documentRenderPage.status === "skipped") await callDocumentGetInitialProps(options.DocumentComponent, options.setDocumentInitialHead);
		else options.setDocumentInitialHead?.(documentRenderPage.head);
		return {
			bodyStream,
			documentRenderPage,
			responseSent: false,
			waitForBody: documentRenderPage.status === "skipped"
		};
	});
	if (documentResult.responseSent && options.documentReqRes?.responsePromise) return options.documentReqRes.responsePromise;
	const { bodyStream, documentRenderPage } = documentResult;
	if (!bodyStream) throw new Error("Pages document render did not produce a body stream");
	const headFromShim = options.getSSRHeadHTML?.() ?? "";
	const traceMetaHTML = getClientTraceMetadataHTML(options.clientTraceMetadata);
	const ssrHeadHTML = headFromShim;
	let tailHeadHTML = traceMetaHTML;
	if (documentRenderPage.status === "rendered" && documentRenderPage.stylesHTML) {
		if (tailHeadHTML) tailHeadHTML += "\n  ";
		tailHeadHTML += documentRenderPage.stylesHTML;
	}
	const { prefix: shellPrefix, suffix: shellSuffix } = await buildPagesShellHtml(fontHeadHTML, nextDataScript, {
		assetTags: options.assetTags,
		disableOptimizedLoading: options.disableOptimizedLoading,
		DocumentComponent: options.DocumentComponent,
		renderDocumentToString: options.renderDocumentToString,
		ssrHeadHTML,
		tailHeadHTML,
		resolvedDocProps: documentRenderPage.status === "skipped" ? null : documentRenderPage.docProps,
		crossOrigin: options.crossOrigin
	});
	options.clearSsrContext();
	const responseHeaders = new Headers({ "Content-Type": "text/html; charset=utf-8" });
	const finalStatus = applyGsspHeaders(responseHeaders, options.gsspRes ?? options.documentReqRes?.res ?? null, options.statusCode);
	let responseBodyStream = bodyStream;
	if (!options.scriptNonce && options.isrRevalidateSeconds !== null && (options.isrRevalidateSeconds === false || options.isrRevalidateSeconds > 0)) {
		const cacheBodyStreamPair = bodyStream.tee();
		responseBodyStream = cacheBodyStreamPair[0];
		const cacheBodyStream = cacheBodyStreamPair[1];
		const isrPathname = options.isrCachePathname ?? options.routeUrl.split("?")[0];
		const cacheWriteOptions = {
			cacheKey: options.isrCacheKey("pages", isrPathname),
			expireSeconds: options.expireSeconds,
			pageData: options.props ?? { pageProps: options.pageProps },
			revalidateSeconds: options.isrRevalidateSeconds,
			routePattern: options.routePattern,
			setCache: options.isrSet,
			shellPrefix,
			shellSuffix,
			status: options.isStaticPropsRoute ? options.statusCode ?? 200 : finalStatus,
			stream: cacheBodyStream
		};
		if (options.isOnDemandRevalidate || options.isStaleRegeneration) await writePagesIsrCache(cacheWriteOptions);
		else schedulePagesIsrCacheWrite(cacheWriteOptions);
	}
	if (!options.isOnDemandRevalidate && options.documentReqRes?.res.headersSent && options.documentReqRes.responsePromise) {
		responseBodyStream.cancel().catch(() => {});
		return options.documentReqRes.responsePromise;
	}
	const compositeStream = await buildPagesCompositeStream(responseBodyStream, shellPrefix, shellSuffix);
	const userSetCacheControl = responseHeaders.has("Cache-Control");
	if (hasCdnResponsePolicy(responseHeaders)) markRouteCacheabilityExplicitResponsePolicy();
	if (options.scriptNonce) responseHeaders.set("Cache-Control", NO_STORE_CACHE_CONTROL);
	else if (options.isrRevalidateSeconds !== null) {
		const isrPathname = options.isrCachePathname ?? options.routeUrl.split("?")[0];
		const pathTag = pagesPathCacheTag(isrPathname);
		applyCdnResponseHeaders(responseHeaders, {
			cacheControl: buildMissIsrCacheControl(options.isrRevalidateSeconds, options.expireSeconds),
			tags: [pathTag]
		});
		applyPagesPrerenderRevalidateHeader(responseHeaders, options.isrRevalidateSeconds);
		if (options.isOnDemandRevalidate) {
			responseHeaders.set(NEXTJS_CACHE_HEADER, "REVALIDATED");
			responseHeaders.set(VINEXT_REVALIDATED_CACHE_TAG_HEADER, encodeURIComponent(pathTag));
		} else setCacheStateHeaders(responseHeaders, "MISS");
	} else if (options.isStaticPropsRoute && shouldUseNextDeployCacheControl()) responseHeaders.set("Cache-Control", BROWSER_REVALIDATE_CACHE_CONTROL);
	else if ((options.gsspRes || options.isInitialPropsRender || options.isFallback) && !userSetCacheControl) responseHeaders.set("Cache-Control", NEVER_CACHE_CONTROL);
	if (options.fontLinkHeader) responseHeaders.set("Link", options.fontLinkHeader);
	if (options.userAgent && isPagesStreamingBot(options.userAgent)) {
		const fullHtml = await readStreamAsText(compositeStream);
		const etag = generatePagesETag(fullHtml);
		responseHeaders.set("ETag", etag);
		if (isPageNotModified({
			cacheControl: options.requestCacheControl,
			ifModifiedSince: options.ifModifiedSince,
			ifNoneMatch: options.ifNoneMatch
		}, etag) && rendersPagesNotModified(finalStatus)) return new Response(null, {
			status: 304,
			headers: responseHeaders
		});
		return new Response(fullHtml, {
			status: finalStatus,
			headers: responseHeaders
		});
	}
	return Object.assign(new Response(compositeStream, {
		status: finalStatus,
		headers: responseHeaders
	}), { __vinextStreamedHtmlResponse: true });
}
//#endregion
export { applyPagesPrerenderRevalidateHeader, buildPagesNextDataScript, generatePagesETag, isPagesStreamingBot, renderPagesPageResponse, rendersPagesNotModified };
