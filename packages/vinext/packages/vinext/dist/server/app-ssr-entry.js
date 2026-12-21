import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { notFoundResponse } from "./http-error-responses.js";
import { isOpenRedirectShaped, repeatedSlashRedirectResponse } from "./open-redirect.js";
import "./server-globals.js";
import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { isPprFallbackShellAbortError } from "../shims/ppr-fallback-shell.js";
import { onRenderDynamicLatched } from "../shims/internal/headers-state.js";
import { AppRouterContext } from "../shims/internal/app-router-context.js";
import { appendAssetDeploymentIdQuery } from "../utils/deployment-id.js";
import { withScriptNonce } from "../shims/script-nonce-context.js";
import { createInlineScriptTag, createNonceAttribute, escapeHtmlAttr, safeJsonStringify } from "./html.js";
import { getClientTraceMetadataHTML, markClientTraceMetadataBlock } from "./client-trace-metadata.js";
import { setPagesClientAssets } from "./pages-client-assets.js";
import { RSC_FORM_STATE_GLOBAL } from "../client/browser-globals.js";
import { createNavigationRuntimeRenderedSearchScript, createNavigationRuntimeRscCompatibilityScript, createNavigationRuntimeRscMetadataScript, createRscEmbedTransform, createTickBufferedTransform, rewriteInlineCssStylesheetLinks, waitAtLeastOneReactRenderTask } from "./app-ssr-stream.js";
import { isBailoutToCSRError, isDynamicServerError } from "../shims/navigation-errors.js";
import { ServerInsertedHTMLContext, clearServerInsertedHTML, getBfcacheIdMapContext, registerServerInsertedHTMLCallback, renderServerInsertedHTML, setNavigationContext } from "../shims/navigation-context-state.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { createInitialBfcacheMaps } from "./app-bfcache-identity.js";
import { withAppRouterTree } from "../shims/app-router-tree-context.js";
import { BeforeInteractiveContext } from "../shims/before-interactive-context.js";
import { runWithRootParamsScope } from "../shims/root-params.js";
import { CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL, withCaughtNotFoundBoundaries } from "../shims/caught-not-found-boundaries.js";
import "../shims/navigation-server.js";
import { BfcacheIdentityMapContext } from "../shims/slot.js";
import DefaultGlobalError from "../shims/default-global-error.js";
import { runWithNavigationContext } from "../shims/navigation-state.js";
import { createAppRouteTree } from "./app-route-tree.js";
import { ssrServerConsumerManifest } from "./app-client-reference-manifest.js";
import { createClientReferencePreloader, resolveRouteClientReferences } from "./app-client-reference-preloader.js";
import { getNextErrorDigest } from "./next-error-digest.js";
import { createSsrErrorMetaRenderer } from "./app-ssr-error-meta.js";
import { createClientPageSsrSearchParamsSource } from "./app-page-search-params-observation.js";
import { createRenderStreamCancellation, isAppRenderAbortError } from "./app-render-abort-error.js";
import { startCandidateSearchParamsGate } from "./app-ssr-search-params-gate.js";
import { isSrvxAbsoluteFormTarget } from "./srvx-request-target.js";
import { renderBeforeInteractiveInlineScripts } from "./before-interactive-head.js";
import { createInitialDevServerErrorScript } from "./dev-initial-server-error.js";
import { createStreamedClientReferences, renderStreamedStylesheets, resetStreamedClientReferences, runWithStreamedClientReferences, wrapClientReferenceRequire } from "./app-streamed-client-references.js";
import { ssrAppRouterInstance } from "./app-ssr-router-instance.js";
import { Fragment, createElement, use } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { preinitModule, preloadModule } from "react-dom";
import { createFromReadableStream } from "@vitejs/plugin-rsc/ssr";
import clientReferences, { routeClientReferences } from "virtual:vite-rsc/client-references";
import pagesClientAssets from "virtual:vinext-pages-client-assets";
//#region src/server/app-ssr-entry.ts
setPagesClientAssets(pagesClientAssets);
/**
* Default cap for the preload `Link` header, matching Next.js's
* `defaultConfig.reactMaxHeadersLength`. Used when no config value threads
* through (e.g. error-boundary renders) so React's internal cap agrees with
* the response-layer combine cap.
*/
const DEFAULT_REACT_MAX_HEADERS_LENGTH = 6e3;
/**
* plugin-rsc's SSR `createFromReadableStream` spreads these over its own
* options, whose type leaves out the consumer manifest.
*/
const SSR_FLIGHT_OPTIONS = { serverConsumerManifest: ssrServerConsumerManifest };
function isStaticPrerenderModule(value) {
	return typeof value === "object" && value !== null && "prerender" in value && typeof value.prerender === "function";
}
async function loadStaticPrerender() {
	const staticRenderer = await import("react-dom/static");
	if (isStaticPrerenderModule(staticRenderer)) return staticRenderer.prerender;
	throw new Error("[vinext] react-dom/static did not expose prerender().");
}
function createUtf8Stream(html) {
	const encoder = new TextEncoder();
	return new ReadableStream({ start(controller) {
		controller.enqueue(encoder.encode(html));
		controller.close();
	} });
}
function buildBootstrapModuleScript(bootstrapModuleUrl, nonce, crossOrigin) {
	if (!bootstrapModuleUrl) return "";
	const crossOriginAttribute = crossOrigin === void 0 ? "" : ` crossorigin="${crossOrigin === "use-credentials" ? "use-credentials" : ""}"`;
	return `<script type="module"${createNonceAttribute(nonce)} src="` + escapeHtmlAttr(bootstrapModuleUrl) + `"${crossOriginAttribute} id="_R_" async="" fetchPriority="low"><\/script>`;
}
function renderSsrErrorDocumentShell(bootstrapModuleUrl, nonce, crossOrigin) {
	const html = renderToStaticMarkup(createElement(DefaultGlobalError, { error: null })).replace("<head>", "<head><meta name=\"robots\" content=\"noindex\"/>").replace("<style>", "<style data-vinext-error-shell-style=\"\">");
	const bootstrapScript = buildBootstrapModuleScript(bootstrapModuleUrl, nonce, crossOrigin);
	if (!bootstrapScript) return createUtf8Stream(`<!DOCTYPE html>${html}`);
	const documentClose = "</body></html>";
	if (!html.endsWith(documentClose)) return createUtf8Stream(`<!DOCTYPE html>${html}${bootstrapScript}`);
	return createUtf8Stream(`<!DOCTYPE html>${html.slice(0, -14)}${bootstrapScript}${documentClose}`);
}
if (process.env.NODE_ENV === "production") {
	const async = routeClientReferences?.async;
	wrapClientReferenceRequire(new Set(Array.isArray(async) ? async.map((index) => routeClientReferences.references[index]) : []), (id) => clientReferences[id]);
}
const clientReferencePreloader = createClientReferencePreloader({
	getReferences() {
		return clientReferences;
	},
	getClientRequire() {
		return globalThis.__vite_rsc_client_require__;
	},
	onPreloadError(id, error) {
		if (process.env.NODE_ENV !== "production") console.warn("[vinext] failed to preload client ref:", id, error);
	}
});
const BfcacheIdMapContext = getBfcacheIdMapContext();
function ssrErrorDigest(input) {
	let hash = 5381;
	for (let i = input.length - 1; i >= 0; i--) hash = hash * 33 ^ input.charCodeAt(i);
	return (hash >>> 0).toString();
}
function getErrorMessage(error) {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;
	return Object.prototype.toString.call(error);
}
function renderInsertedHtml(insertedElements) {
	let insertedHTML = "";
	for (const element of insertedElements) try {
		insertedHTML += renderToStaticMarkup(createElement(Fragment, null, element));
	} catch {}
	return insertedHTML;
}
function renderFontHtml(fontData, nonce, options = {}) {
	if (!fontData) return "";
	let fontHTML = "";
	const nonceAttr = createNonceAttribute(nonce);
	const includeStyles = options.includeStyles ?? true;
	for (const url of fontData.links ?? []) fontHTML += `<link rel="stylesheet"${nonceAttr} href="${escapeHtmlAttr(appendAssetDeploymentIdQuery(url))}" />\n`;
	for (const preload of fontData.preloads ?? []) fontHTML += `<link rel="preload"${nonceAttr} href="${escapeHtmlAttr(preload.href)}" as="font" type="${escapeHtmlAttr(preload.type)}" crossorigin />\n`;
	if (includeStyles && fontData.styles && fontData.styles.length > 0) fontHTML += `<style data-vinext-fonts${nonceAttr}>${fontData.styles.join("\n")}</style>\n`;
	return fontHTML;
}
function hasInlineCssManifest(manifest) {
	return manifest !== void 0 && Object.keys(manifest).length > 0;
}
/**
* Extract the bootstrap module URL from the `import("...")` string that
* `import.meta.viteRsc.loadBootstrapScriptContent("index")` returns.
*
* The plugin-rsc helper returns the bootstrap as an inline call so we can
* inject it via `bootstrapScriptContent`. We instead pass the URL to
* React's `bootstrapModules` option so a real
* `<script type="module" src="…">` tag ends up in the streamed HTML —
* this exposes the URL to anything that reads `script.attribs.src` (e.g.
* the Next.js asset-prefix fixture test). The same URL also feeds the
* `<link rel="modulepreload">` we emit ahead of the bootstrap.
*
* Returns `undefined` when the helper produced no URL (older plugin-rsc
* versions, or a custom client entry that disables bootstrap content).
*/
function extractBootstrapModuleUrl(bootstrapScriptContent) {
	if (!bootstrapScriptContent) return void 0;
	return bootstrapScriptContent.match(/import\(["']([^"']+)["']\)/)?.[1] ?? void 0;
}
function buildModulePreloadHtml(bootstrapModuleUrl, nonce) {
	if (!bootstrapModuleUrl) return "";
	return `<link rel="modulepreload"${createNonceAttribute(nonce)} href="${escapeHtmlAttr(bootstrapModuleUrl)}" crossorigin="${pagesClientAssets.crossOrigin ?? ""}" fetchPriority="low" />\n`;
}
function buildHeadInjectionHtml(navContext, bootstrapPreloadUrl, formState, insertedHTML, fontHTML, dynamicStaleTimeSeconds, searchParamsFromBrowser, scriptNonce) {
	const navPayload = {
		pathname: navContext.pathname,
		searchParams: [...navContext.searchParams.entries()]
	};
	const rscMetadataScript = createInlineScriptTag(createNavigationRuntimeRscMetadataScript(navContext.params, navPayload, dynamicStaleTimeSeconds, searchParamsFromBrowser), scriptNonce);
	const compatibilityScript = createNavigationRuntimeRscCompatibilityScript();
	const rscCompatibilityScript = compatibilityScript === "" ? "" : createInlineScriptTag(compatibilityScript, scriptNonce);
	const formStateScript = formState === null ? "" : createInlineScriptTag("self[" + safeJsonStringify(RSC_FORM_STATE_GLOBAL) + "]=" + safeJsonStringify(formState), scriptNonce);
	return rscMetadataScript + rscCompatibilityScript + formStateScript + buildModulePreloadHtml(bootstrapPreloadUrl, scriptNonce) + insertedHTML + fontHTML;
}
function requireNavigationContext(navContext) {
	if (!navContext) throw new Error("App SSR requires navigation context for BFCache state keys");
	return navContext;
}
async function handleSsr(rscStream, navContext, fontData, options) {
	return runWithNavigationContext(async () => {
		const assetCrossOrigin = pagesClientAssets.crossOrigin ?? "";
		const searchParamsGate = options?.isCacheCandidate === true && options.isStaticGeneration !== true && options.isForceStatic !== true ? startCandidateSearchParamsGate() : null;
		let rendersDynamic = false;
		const stopWatchingDynamic = searchParamsGate ? onRenderDynamicLatched(() => {
			rendersDynamic = true;
		}) : null;
		const requiredNavigationContext = requireNavigationContext(navContext);
		const ssrNavigationContext = {
			...requiredNavigationContext,
			isStaticGeneration: options?.isStaticGeneration,
			isForceStatic: options?.isForceStatic,
			searchParamsGate: searchParamsGate?.gate,
			getClientPageSearchParams: createClientPageSsrSearchParamsSource(requiredNavigationContext.searchParams, {
				isForceStatic: options?.isForceStatic,
				isPprFallbackShell: options?.pprFallbackShellSignal !== void 0
			})
		};
		const routeReferences = options?.pprFallbackShellSignal ? void 0 : resolveRouteClientReferences(routeClientReferences, options?.preloadRoutePattern);
		const streamedReferences = createStreamedClientReferences(routeReferences, options?.scriptNonce, assetCrossOrigin);
		await clientReferencePreloader.preload(routeReferences?.references, streamedReferences?.streamed);
		setNavigationContext(ssrNavigationContext);
		clearServerInsertedHTML();
		const cleanup = () => {
			stopWatchingDynamic?.();
			setNavigationContext(null);
			clearServerInsertedHTML();
		};
		const rootParams = options?.rootParams ?? {};
		return runWithRootParamsScope(rootParams, async () => {
			try {
				let ssrStream;
				let rscEmbed;
				if (options?.sideStream) {
					ssrStream = rscStream;
					rscEmbed = createRscEmbedTransform(options.sideStream, {
						mirrorNextFlight: options?.mirrorNextFlight,
						scriptNonce: options?.scriptNonce,
						getInitialNavigationCacheMetadata: options?.getInitialNavigationCacheMetadata
					});
					if (options.capturedRscDataRef) options.capturedRscDataRef.value = rscEmbed.getRawBuffer();
				} else {
					const [s1, s2] = rscStream.tee();
					ssrStream = s1;
					rscEmbed = createRscEmbedTransform(s2, {
						mirrorNextFlight: options?.mirrorNextFlight,
						scriptNonce: options?.scriptNonce,
						getInitialNavigationCacheMetadata: options?.getInitialNavigationCacheMetadata
					});
				}
				if (searchParamsGate) ssrStream = searchParamsGate.settleWhenConsumed(ssrStream);
				let flightRoot = null;
				function VinextFlightRoot() {
					for (const moduleUrl of pagesClientAssets.appBootstrapPreinitModules ?? []) preinitModule(moduleUrl, {
						as: "script",
						crossOrigin: assetCrossOrigin,
						fetchPriority: "low",
						nonce: options?.scriptNonce
					});
					for (const moduleUrl of pagesClientAssets.appBootstrapPreloadModules ?? []) preloadModule(moduleUrl, {
						as: "script",
						crossOrigin: assetCrossOrigin,
						fetchPriority: "low",
						nonce: options?.scriptNonce
					});
					if (pagesClientAssets.appRouteManifestModule) preloadModule(pagesClientAssets.appRouteManifestModule, {
						as: "script",
						crossOrigin: assetCrossOrigin,
						fetchPriority: "low",
						nonce: options?.scriptNonce
					});
					if (!flightRoot) flightRoot = createFromReadableStream(ssrStream, SSR_FLIGHT_OPTIONS);
					const wireElements = use(flightRoot);
					const elements = AppElementsWire.decode(wireElements);
					const metadata = AppElementsWire.readMetadata(elements);
					const bfcacheMaps = createInitialBfcacheMaps({
						elements,
						metadata
					});
					const routeTree = createAppRouteTree({
						elements,
						historyCommit: null,
						routeId: metadata.routeId
					});
					const identityMapTree = createElement(BfcacheIdentityMapContext.Provider, { value: bfcacheMaps.identities }, routeTree);
					return BfcacheIdMapContext ? createElement(BfcacheIdMapContext.Provider, { value: bfcacheMaps.bfcacheIds }, identityMapTree) : identityMapTree;
				}
				const flightRootElement = createElement(VinextFlightRoot);
				const root = AppRouterContext ? createElement(AppRouterContext.Provider, { value: ssrAppRouterInstance }, flightRootElement) : flightRootElement;
				const ssrTree = ServerInsertedHTMLContext ? createElement(ServerInsertedHTMLContext.Provider, { value: registerServerInsertedHTMLCallback }, root) : root;
				const beforeInteractiveInlineScripts = [];
				const registerBeforeInteractiveInlineScript = (script) => {
					beforeInteractiveInlineScripts.push(script);
				};
				const treeWithBeforeInteractive = createElement(BeforeInteractiveContext.Provider, { value: registerBeforeInteractiveInlineScript }, ssrTree);
				const ssrRoot = withScriptNonce(withAppRouterTree(treeWithBeforeInteractive), options?.scriptNonce);
				const bootstrapModuleUrl = extractBootstrapModuleUrl(await import.meta.viteRsc.loadBootstrapScriptContent("index"));
				const errorMetaRenderer = createSsrErrorMetaRenderer({ basePath: options?.basePath });
				const pprFallbackShellSignal = options?.pprFallbackShellSignal;
				const htmlCancellation = createRenderStreamCancellation();
				let reactLinkHeader = "";
				const maxHeadersLength = options?.reactMaxHeadersLength ?? DEFAULT_REACT_MAX_HEADERS_LENGTH;
				const captureHeaders = maxHeadersLength > 0;
				const renderOptions = {
					bootstrapModules: bootstrapModuleUrl ? [{
						src: bootstrapModuleUrl,
						crossOrigin: assetCrossOrigin
					}] : void 0,
					formState: options?.formState ?? null,
					nonce: options?.scriptNonce,
					onHeaders: captureHeaders ? (headers) => {
						const link = headers.get("Link");
						if (link) reactLinkHeader = link;
					} : void 0,
					maxHeadersLength: captureHeaders ? maxHeadersLength : void 0,
					signal: options?.signal,
					onError(error) {
						if (pprFallbackShellSignal && isPprFallbackShellAbortError(error)) return;
						if (isAppRenderAbortError(error) || htmlCancellation.isReason(error)) return;
						errorMetaRenderer.capture(error);
						const instrumentationDigest = options?.onSsrError?.(error);
						if (typeof instrumentationDigest === "string") return instrumentationDigest;
						const existingDigest = getNextErrorDigest(error);
						if (existingDigest !== null) return existingDigest;
						if (process.env.NODE_ENV === "production" && error) return ssrErrorDigest(getErrorMessage(error) + (error instanceof Error ? error.stack ?? "" : ""));
					}
				};
				let htmlStream;
				let renderComplete = Promise.resolve();
				let shellErrorRecovered = false;
				let ssrOnlyShellError;
				let caughtShellError;
				let caughtBoundaries = null;
				let shouldDelayInitialHtmlPull = false;
				const prepareCaughtNotFoundRoot = (error) => {
					const caughtNotFoundBoundaries = options?.resolveCaughtNotFoundBoundaries?.(error) ?? null;
					if (!caughtNotFoundBoundaries || caughtNotFoundBoundaries.length === 0) return null;
					const replayedRscStream = rscEmbed.replay({ keepOpen: pprFallbackShellSignal !== void 0 });
					if (!replayedRscStream) return null;
					ssrStream = replayedRscStream;
					flightRoot = null;
					beforeInteractiveInlineScripts.length = 0;
					clearServerInsertedHTML();
					resetStreamedClientReferences(streamedReferences, routeReferences);
					const boundaries = {
						ids: new Set(caughtNotFoundBoundaries),
						rendered: /* @__PURE__ */ new Set()
					};
					caughtBoundaries = boundaries;
					return withCaughtNotFoundBoundaries(boundaries, ssrRoot);
				};
				if (pprFallbackShellSignal) {
					const prerender = await loadStaticPrerender();
					const prerenderFallbackShell = async (root) => {
						const htmlAbortController = new AbortController();
						const pendingHtml = runWithStreamedClientReferences(streamedReferences, () => prerender(root, {
							...renderOptions,
							signal: htmlAbortController.signal
						}));
						setTimeout(() => htmlAbortController.abort(), 0);
						return (await pendingHtml).prelude;
					};
					try {
						htmlStream = await prerenderFallbackShell(ssrRoot);
					} catch (error) {
						const caughtRoot = prepareCaughtNotFoundRoot(error);
						if (!caughtRoot) throw error;
						htmlStream = await prerenderFallbackShell(caughtRoot);
						caughtShellError = error;
					}
				} else {
					let streamingHtmlStream;
					try {
						streamingHtmlStream = await runWithStreamedClientReferences(streamedReferences, () => renderToReadableStream(ssrRoot, { ...renderOptions }));
						renderComplete = streamingHtmlStream.allReady;
						if (options?.waitForAllReady === true) await streamingHtmlStream.allReady;
						else shouldDelayInitialHtmlPull = true;
						htmlStream = streamingHtmlStream;
					} catch (error) {
						streamingHtmlStream?.cancel().catch(() => {});
						const caughtRoot = prepareCaughtNotFoundRoot(error);
						if (caughtRoot) {
							let caughtHtmlStream;
							try {
								caughtHtmlStream = await runWithStreamedClientReferences(streamedReferences, () => renderToReadableStream(caughtRoot, renderOptions));
								if (options?.waitForAllReady === true) await caughtHtmlStream.allReady;
							} catch (caughtRenderError) {
								caughtHtmlStream?.cancel().catch(() => {});
								throw caughtRenderError;
							}
							renderComplete = caughtHtmlStream.allReady;
							shouldDelayInitialHtmlPull = options?.waitForAllReady !== true;
							caughtShellError = error;
							htmlStream = caughtHtmlStream;
						} else if (options?.fallbackToErrorDocumentOnShellError !== true || isNavigationSignalError(error) || isBailoutToCSRError(error) || isDynamicServerError(error)) throw error;
						else {
							shellErrorRecovered = true;
							if (options?.isServerComponentError?.(error) !== true) ssrOnlyShellError = error;
							htmlStream = renderSsrErrorDocumentShell(bootstrapModuleUrl, options?.scriptNonce, assetCrossOrigin);
						}
					}
				}
				const inlineCssManifest = globalThis.__VINEXT_INLINE_CSS__;
				const fontStyles = fontData?.styles ?? [];
				const mergeFontStylesIntoInlineCss = fontStyles.length > 0 && hasInlineCssManifest(inlineCssManifest);
				const inlineCssFontStyles = mergeFontStylesIntoInlineCss ? fontStyles.join("\n") : "";
				const inlineCssFontStyleFallbackHTML = mergeFontStylesIntoInlineCss ? renderFontHtml({ styles: fontStyles }, options?.scriptNonce) : "";
				const fontHTML = renderFontHtml(fontData, options?.scriptNonce, { includeStyles: !mergeFontStylesIntoInlineCss });
				let traceMetaHTML = null;
				const getTraceMetaHTML = () => {
					if (traceMetaHTML === null) traceMetaHTML = markClientTraceMetadataBlock(getClientTraceMetadataHTML(options?.clientTraceMetadata, options?.isStaticGeneration), options?.clientTraceMetadataMarker);
					return traceMetaHTML;
				};
				let didInjectHeadHTML = false;
				let headHidQuery = false;
				let didSendRenderedSearch = false;
				const getRenderedSearchHTML = () => {
					if (!headHidQuery || !rendersDynamic || didSendRenderedSearch) return "";
					didSendRenderedSearch = true;
					const search = ssrNavigationContext.searchParams.toString();
					return createInlineScriptTag(createNavigationRuntimeRenderedSearchScript(search ? `?${search}` : ""), options?.scriptNonce);
				};
				const getInsertedHTML = () => {
					const insertedHTML = renderInsertedHtml(renderServerInsertedHTML());
					const errorMetaHTML = errorMetaRenderer.flush();
					const initialDevServerErrorHTML = createInitialDevServerErrorScript(options?.initialDevServerError ?? ssrOnlyShellError, options?.scriptNonce);
					if (didInjectHeadHTML) return insertedHTML + errorMetaHTML + getRenderedSearchHTML();
					didInjectHeadHTML = true;
					const hidesQuery = searchParamsGate !== null && searchParamsGate.gate.decision !== "real";
					headHidQuery = hidesQuery;
					const isSearchParamsFromBrowser = hidesQuery || (options?.isStaticGeneration === true ? options.isForceStatic !== true : void 0);
					return buildHeadInjectionHtml(hidesQuery ? {
						...ssrNavigationContext,
						searchParams: new URLSearchParams()
					} : ssrNavigationContext, shellErrorRecovered ? bootstrapModuleUrl : void 0, options?.formState ?? null, insertedHTML + errorMetaHTML + (caughtBoundaries === null ? "" : createInlineScriptTag(`self.${CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL}=${safeJsonStringify([...caughtBoundaries.rendered])}`, options?.scriptNonce)) + getTraceMetaHTML() + initialDevServerErrorHTML + rewriteInlineCssStylesheetLinks(renderStreamedStylesheets(streamedReferences), inlineCssManifest, "", options?.scriptNonce).html, fontHTML, options?.dynamicStaleTimeSeconds, isSearchParamsFromBrowser, options?.scriptNonce);
				};
				const getBeforeInteractiveHeadHTML = () => renderBeforeInteractiveInlineScripts(beforeInteractiveInlineScripts);
				if (shouldDelayInitialHtmlPull) await waitAtLeastOneReactRenderTask();
				return {
					htmlStream: deferUntilStreamConsumed(htmlStream.pipeThrough(createTickBufferedTransform(rscEmbed, getInsertedHTML, getBeforeInteractiveHeadHTML, inlineCssManifest, inlineCssFontStyles, inlineCssFontStyleFallbackHTML, options?.scriptNonce)), cleanup, void 0, htmlCancellation.record),
					metadataReady: Promise.resolve(),
					renderComplete,
					capturedRscData: options?.capturedRscDataRef?.value ?? null,
					shellErrorRecovered,
					...caughtShellError === void 0 ? {} : { caughtShellError },
					linkHeader: reactLinkHeader
				};
			} catch (error) {
				cleanup();
				throw error;
			}
		});
	});
}
var app_ssr_entry_default = { async fetch(request) {
	if (isSrvxAbsoluteFormTarget(request)) return notFoundResponse();
	const url = new URL(request.url);
	const slashRedirect = repeatedSlashRedirectResponse(url.pathname + url.search);
	if (slashRedirect) return slashRedirect;
	if (isOpenRedirectShaped(url.pathname)) return notFoundResponse();
	const result = await (await import.meta.viteRsc.loadModule("rsc", "index")).default(request);
	if (result instanceof Response) return result;
	if (result == null) return notFoundResponse();
	return new Response(String(result), { status: 200 });
} };
//#endregion
export { app_ssr_entry_default as default, handleSsr };
