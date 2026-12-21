import { isRenderDynamicLatched } from "../shims/internal/headers-state.js";
import { consumeDynamicUsage, consumeInvalidDynamicUsageError } from "../shims/headers.js";
import { _consumeRequestScopedCacheLife } from "../shims/cache-request-state.js";
import { getCollectedFetchTags } from "../shims/fetch-cache.js";
import { readStreamAsText } from "../utils/text-stream.js";
import { buildAppPageFontLinkHeader, teeAppPageRscStreamForCapture } from "./app-page-execution.js";
import { buildAppPageLinkHeader, createAppPageSsrErrorHandler, isAppSsrRenderResult } from "./app-page-stream.js";
import { recordAppPageRenderError, traceAppPageRender } from "./app-page-tracing.js";
import { consumeAppPageRenderObservationState, createAppPageHtmlOutputScope, createAppPageRenderObservation, createAppPageRscOutputScope } from "./app-page-render-observation.js";
import { buildAppPageTags } from "./implicit-tags.js";
//#region src/server/app-page-cache-render.ts
/**
* Render an App page element to HTML (and optionally its RSC payload) for cache
* storage. Combines the RSC stream, SSR handler, observation consumption, and
* cache-tag construction used by both normal ISR revalidation and PPR fallback
* shell regeneration.
*/
async function renderAppPageCacheArtifacts(options) {
	return traceAppPageRender(options.route.pattern, "prerender", (renderSpan) => renderAppPageCacheArtifactsImpl(options, renderSpan));
}
async function renderAppPageCacheArtifactsImpl(options, renderSpan) {
	const rscStream = options.renderToReadableStream(options.element, { onError(error, requestInfo, errorContext) {
		recordAppPageRenderError(renderSpan, error);
		return options.onError(error, requestInfo, errorContext);
	} });
	const rscCapture = teeAppPageRscStreamForCapture(rscStream, options.captureRscData);
	const capturedRscDataRef = { value: null };
	const fontPreloads = options.getFontPreloads();
	const ssrHandler = await options.loadSsrHandler();
	let htmlResult = null;
	let specialErrorDocument = null;
	try {
		htmlResult = await ssrHandler.handleSsr(rscCapture.ssrStream, options.getNavigationContext(), {
			links: options.getFontLinks(),
			styles: options.getFontStyles(),
			preloads: fontPreloads
		}, {
			basePath: options.basePath,
			clientTraceMetadata: options.clientTraceMetadata,
			reactMaxHeadersLength: options.reactMaxHeadersLength,
			rootParams: options.rootParams,
			waitForAllReady: options.waitForAllReady,
			mirrorNextFlight: options.mirrorNextFlight,
			isStaticGeneration: true,
			isForceStatic: options.isForceStatic,
			preloadRoutePattern: options.route.pattern,
			resolveCaughtNotFoundBoundaries: options.resolveCaughtNotFoundBoundaries,
			onSsrError: options.onSsrError && options.isCapturedRscError ? createAppPageSsrErrorHandler((error) => {
				recordAppPageRenderError(renderSpan, error);
				return options.onSsrError?.(error);
			}, options.isCapturedRscError) : options.onSsrError ? (error) => {
				recordAppPageRenderError(renderSpan, error);
				return options.onSsrError?.(error);
			} : void 0,
			...rscCapture.sideStream ? {
				sideStream: rscCapture.sideStream,
				capturedRscDataRef
			} : {}
		});
	} catch (error) {
		if (!options.renderShellSpecialError) throw error;
		await capturedRscDataRef.value?.catch(() => {});
		specialErrorDocument = await options.renderShellSpecialError(error);
		if (!specialErrorDocument) throw error;
	}
	let html = specialErrorDocument?.html ?? "";
	let linkHeader = specialErrorDocument?.linkHeader;
	if (htmlResult) {
		const htmlStream = isAppSsrRenderResult(htmlResult) ? htmlResult.htmlStream : htmlResult;
		const reactLinkHeader = isAppSsrRenderResult(htmlResult) ? htmlResult.linkHeader : void 0;
		linkHeader = buildAppPageLinkHeader(reactLinkHeader, buildAppPageFontLinkHeader(fontPreloads), options.reactMaxHeadersLength);
		html = await readStreamAsText(htmlStream);
		const caughtShellError = isAppSsrRenderResult(htmlResult) ? htmlResult.caughtShellError : void 0;
		if (caughtShellError !== void 0) {
			await capturedRscDataRef.value?.catch(() => {});
			specialErrorDocument = await options.renderShellSpecialError?.(caughtShellError, {
				html,
				linkHeader
			}) ?? null;
			if (!specialErrorDocument) throw caughtShellError;
			html = specialErrorDocument.html;
			linkHeader = specialErrorDocument.linkHeader;
		}
	}
	let rscData;
	if (options.captureRscData) {
		const capturedPromise = capturedRscDataRef.value;
		if (!capturedPromise) throw new Error("[vinext] Expected captured RSC data while rendering app page cache artifacts");
		rscData = await capturedPromise;
	}
	const cacheLife = _consumeRequestScopedCacheLife();
	const tags = buildAppPageTags(options.cleanPathname, getCollectedFetchTags(), options.route.routeSegments);
	const observationState = consumeAppPageRenderObservationState();
	consumeInvalidDynamicUsageError();
	const usedDynamicApi = consumeDynamicUsage() || isRenderDynamicLatched();
	const htmlRenderObservation = createAppPageRenderObservation({
		boundaryOutcome: { kind: "success" },
		cacheability: "public",
		cacheTags: tags,
		cleanPathname: options.cleanPathname,
		completeness: "complete",
		output: createAppPageHtmlOutputScope({
			element: options.element,
			renderEpoch: null,
			rootBoundaryId: null,
			routePattern: options.route.pattern
		}),
		params: options.navigationParams,
		state: observationState
	});
	const result = {
		html,
		htmlRenderObservation,
		...linkHeader ? { linkHeader } : {},
		...specialErrorDocument ? {
			headers: specialErrorDocument.headers,
			status: specialErrorDocument.status
		} : {},
		tags,
		usedDynamicApi,
		cacheControl: typeof cacheLife?.revalidate === "number" ? {
			revalidate: cacheLife.revalidate,
			expire: cacheLife.expire,
			stale: cacheLife.stale
		} : void 0
	};
	if (options.captureRscData) {
		result.rscData = rscData;
		result.rscRenderObservation = createAppPageRenderObservation({
			boundaryOutcome: { kind: "success" },
			cacheability: "public",
			cacheTags: tags,
			cleanPathname: options.cleanPathname,
			completeness: "complete",
			output: createAppPageRscOutputScope({
				element: options.element,
				mountedSlotsHeader: options.mountedSlotsHeader,
				renderEpoch: null,
				rootBoundaryId: null,
				routePattern: options.route.pattern
			}),
			params: options.navigationParams,
			state: observationState
		});
	}
	return result;
}
//#endregion
export { renderAppPageCacheArtifacts };
