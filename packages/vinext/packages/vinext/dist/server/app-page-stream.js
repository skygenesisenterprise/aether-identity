import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { markFrameworkLinkHeaders } from "./app-response-header-provenance.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import "./app-rsc-cache-busting.js";
import { applyEdgeRuntimeHeader } from "./app-page-response.js";
import { getNextErrorDigest } from "./next-error-digest.js";
import { isAppRenderAbortError } from "./app-render-abort-error.js";
//#region src/server/app-page-stream.ts
function isAppSsrRenderResult(value) {
	return typeof value === "object" && value !== null && "htmlStream" in value && "metadataReady" in value;
}
const resolvedMetadataReady = Promise.resolve();
function normalizeAppSsrRenderResult(raw, fallbackCapturedRscData = null) {
	if (isAppSsrRenderResult(raw)) return raw;
	return {
		htmlStream: raw,
		metadataReady: resolvedMetadataReady,
		capturedRscData: fallbackCapturedRscData,
		shellErrorRecovered: false
	};
}
/**
* Combine the React-emitted preload `Link` header with vinext's font preload
* `Link` header, capping the result to `reactMaxHeadersLength`.
*
* React already caps its own portion, but vinext emits font preloads through a
* separate channel. Mirroring Next.js — where every preload flows through a
* single capped `onHeaders` callback — we cap the *combined* header here,
* keeping only whole entries that fit and dropping the rest once the limit is
* exceeded. `0` disables emission entirely (matches React); `undefined` falls
* back to the React default of 6000.
*
* React's hints (scripts/modules/styles) come first so that under a tight cap
* the render-critical entries survive and trailing font preloads are dropped
* first.
*/
function buildAppPageLinkHeader(reactLinkHeader, fontLinkHeader, maxHeadersLength) {
	const limit = typeof maxHeadersLength === "number" ? maxHeadersLength : 6e3;
	if (limit <= 0) return "";
	const entries = [];
	for (const source of [reactLinkHeader, fontLinkHeader]) {
		if (!source) continue;
		for (const entry of source.split(", ")) if (entry.length > 0) entries.push(entry);
	}
	let header = "";
	for (const entry of entries) {
		const next = header.length === 0 ? entry : `${header}, ${entry}`;
		if (next.length > limit) break;
		header = next;
	}
	return header;
}
function createAppPageSsrErrorHandler(baseOnError, isCapturedRscError) {
	return (error) => {
		if (isAppRenderAbortError(error)) return void 0;
		if (isCapturedRscError(error)) return getNextErrorDigest(error) ?? void 0;
		return baseOnError(error, void 0, void 0);
	};
}
function createAppPageFontData(options) {
	return {
		links: options.getLinks(),
		preloads: options.getPreloads(),
		styles: options.getStyles()
	};
}
async function renderAppPageHtmlStream(options) {
	const ssrOptions = {
		formState: options.formState ?? null,
		scriptNonce: options.scriptNonce,
		basePath: options.basePath,
		clientTraceMetadata: options.clientTraceMetadata,
		clientTraceMetadataMarker: options.clientTraceMetadataMarker,
		reactMaxHeadersLength: options.reactMaxHeadersLength,
		rootParams: options.rootParams,
		sideStream: options.sideStream,
		capturedRscDataRef: options.capturedRscDataRef,
		pprFallbackShellSignal: options.pprFallbackShellSignal,
		preloadRoutePattern: options.preloadRoutePattern,
		waitForAllReady: options.waitForAllReady,
		isStaticGeneration: options.isStaticGeneration,
		isForceStatic: options.isForceStatic,
		isCacheCandidate: options.isCacheCandidate,
		initialDevServerError: options.initialDevServerError,
		onSsrError: options.onSsrError,
		mirrorNextFlight: options.mirrorNextFlight,
		fallbackToErrorDocumentOnShellError: options.fallbackToErrorDocumentOnShellError,
		isServerComponentError: options.isServerComponentError,
		resolveCaughtNotFoundBoundaries: options.resolveCaughtNotFoundBoundaries,
		dynamicStaleTimeSeconds: options.dynamicStaleTimeSeconds,
		getInitialNavigationCacheMetadata: options.getInitialNavigationCacheMetadata
	};
	return normalizeAppSsrRenderResult(await options.ssrHandler.handleSsr(options.rscStream, options.navigationContext, options.fontData, ssrOptions), options.capturedRscDataRef?.value ?? null);
}
async function renderAppPageHtmlResponse(options) {
	const { htmlStream, linkHeader: reactLinkHeader } = await renderAppPageHtmlStream(options);
	return buildAppPageHtmlDocumentResponse(htmlStream, {
		...options,
		reactLinkHeader
	});
}
function buildAppPageHtmlDocumentResponse(htmlStream, options) {
	const safeStream = deferUntilStreamConsumed(htmlStream, () => {
		options.clearRequestContext();
	});
	const headers = new Headers({
		"Content-Type": "text/html; charset=utf-8",
		Vary: VINEXT_RSC_VARY_HEADER
	});
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	mergeMiddlewareResponseHeaders(headers, options.middlewareHeaders ?? null);
	const frameworkLinkHeader = buildAppPageLinkHeader(options.reactLinkHeader, options.fontLinkHeader, options.reactMaxHeadersLength);
	if (frameworkLinkHeader) headers.append("Link", frameworkLinkHeader);
	const response = new Response(safeStream, {
		status: options.status,
		headers
	});
	markFrameworkLinkHeaders(response.headers, frameworkLinkHeader);
	return response;
}
async function renderAppPageHtmlStreamWithRecovery(options) {
	try {
		const { htmlStream, metadataReady, renderComplete, capturedRscData, linkHeader, shellErrorRecovered, caughtShellError } = normalizeAppSsrRenderResult(await options.renderHtmlStream());
		options.onShellRendered?.();
		const caughtSpecialError = caughtShellError === void 0 ? null : options.resolveSpecialError(caughtShellError);
		if (caughtSpecialError) return {
			htmlStream: null,
			response: await options.renderSpecialErrorResponse(caughtSpecialError, {
				htmlStream,
				linkHeader
			}),
			metadataReady: resolvedMetadataReady,
			renderComplete: renderComplete ?? resolvedMetadataReady,
			capturedRscData: null,
			shellErrorRecovered: false
		};
		return {
			htmlStream,
			response: null,
			metadataReady,
			renderComplete: renderComplete ?? resolvedMetadataReady,
			capturedRscData,
			shellErrorRecovered: shellErrorRecovered === true,
			linkHeader
		};
	} catch (error) {
		const specialError = options.resolveSpecialError(error);
		if (specialError) return {
			htmlStream: null,
			response: await options.renderSpecialErrorResponse(specialError),
			metadataReady: resolvedMetadataReady,
			renderComplete: resolvedMetadataReady,
			capturedRscData: null,
			shellErrorRecovered: false
		};
		const boundaryResponse = await options.renderErrorBoundaryResponse(error);
		if (boundaryResponse) return {
			htmlStream: null,
			response: boundaryResponse,
			metadataReady: resolvedMetadataReady,
			renderComplete: resolvedMetadataReady,
			capturedRscData: null,
			shellErrorRecovered: false
		};
		throw error;
	}
}
function createAppPageRscErrorTracker(baseOnError) {
	let capturedError = null;
	let capturedSpecialError = null;
	const capturedErrors = /* @__PURE__ */ new Set();
	const capturedDigests = /* @__PURE__ */ new Set();
	const specialErrorsByDigest = /* @__PURE__ */ new Map();
	return {
		getCapturedError() {
			return capturedError;
		},
		getCapturedSpecialError() {
			return capturedSpecialError;
		},
		getCapturedSpecialErrors(error) {
			const digest = getNextErrorDigest(error);
			return digest !== null && specialErrorsByDigest.get(digest) || [];
		},
		isCapturedError(error) {
			if (capturedErrors.has(error)) return true;
			const digest = getNextErrorDigest(error);
			return digest !== null && capturedDigests.has(digest);
		},
		onRenderError(error, requestInfo, errorContext) {
			if (isNavigationSignalError(error)) {
				if (capturedSpecialError === null) capturedSpecialError = error;
			} else {
				capturedError = error;
				capturedErrors.add(error);
			}
			const result = baseOnError(error, requestInfo, errorContext);
			const digest = typeof result === "string" ? result : getNextErrorDigest(error);
			if (digest !== null && !isNavigationSignalError(error)) capturedDigests.add(digest);
			else if (digest !== null) specialErrorsByDigest.set(digest, [...specialErrorsByDigest.get(digest) ?? [], error]);
			return result;
		}
	};
}
//#endregion
export { buildAppPageHtmlDocumentResponse, buildAppPageLinkHeader, createAppPageFontData, createAppPageRscErrorTracker, createAppPageSsrErrorHandler, deferUntilStreamConsumed, isAppSsrRenderResult, renderAppPageHtmlResponse, renderAppPageHtmlStream, renderAppPageHtmlStreamWithRecovery };
