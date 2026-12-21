import { stripBasePath } from "../utils/base-path.js";
import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { NEVER_CACHE_CONTROL, applyCdnResponseHeaders } from "./cache-control.js";
import { isRenderDynamicLatched, isStaticGenerationAccessError } from "../shims/internal/headers-state.js";
import { copyLinkHeaderProvenance } from "./app-response-header-provenance.js";
import { createArtifactCompatibilityEnvelope } from "./artifact-compatibility.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { withUseCacheLayoutMarker } from "../shims/internal/app-page-props-cache-key.js";
import { rewriteClientHookError } from "../shims/client-hook-error.js";
import DefaultGlobalError from "../shims/default-global-error.js";
import { ErrorBoundary, GlobalErrorBoundary, SerializedErrorBoundary } from "../shims/error-boundary.js";
import { LayoutSegmentProvider } from "../shims/layout-segment-context.js";
import { MetadataHead, ViewportHead } from "../shims/metadata.js";
import { buildRscRedirectFlightStream } from "./app-rsc-redirect-flight.js";
import { bufferAppPageBinaryStream, buildAppPageSpecialErrorResponse, resolveAppPageSpecialError } from "./app-page-execution.js";
import { createAppPageMetadataSearchParamsObserver } from "./app-page-search-params-observation.js";
import { resolveAppPageBranchParams, resolveAppPageSegmentParams } from "./app-page-params.js";
import { hasAppPageDynamicMetadata, prepareAppPageHead, resolveActiveParallelRouteHeadInputs, resolveAppPageHead, resolveInterceptLayoutsBesidePage, slotInterceptKeepsSourceHead } from "./app-page-head.js";
import { renderAppPageBoundaryResponse, resolveAppPageErrorBoundary, resolveAppPageHttpAccessBoundaryModule, wrapAppPageBoundaryElement } from "./app-page-boundary.js";
import { createRouteNotFoundHeadPlanOptions, recoverAppPageRouteHead, resolveHttpAccessFallbackMetadata, resolveHttpAccessFallbackViewport } from "./app-page-http-access-fallback-metadata.js";
import "./app-rsc-route-matching.js";
import { resolveSlotParamOverrides } from "./app-page-navigation-params.js";
import { createAppPageFontData, createAppPageRscErrorTracker, createAppPageSsrErrorHandler, renderAppPageHtmlResponse } from "./app-page-stream.js";
import { createAppPageLayoutEntries, createAppPageRouteBodyMetadata, createAppPageSourcePage } from "./app-page-route-wiring.js";
import { Fragment, Suspense, createElement } from "react";
//#region src/server/app-page-boundary-render.ts
async function AppPageBoundaryStreamedMetadata(props) {
	return createAppPageRouteBodyMetadata(await props.metadata, props.pathname, "body", props.trailingSlash, props.scriptNonce);
}
AppPageBoundaryStreamedMetadata.displayName = "Vinext.StreamingMetadata";
/** Holds the response open until a head it doesn't render settles, as Next.js streams it. */
async function AppPageBoundarySettledHead(props) {
	await props.head;
	return null;
}
AppPageBoundarySettledHead.displayName = "Vinext.ErrorShellMetadata";
/**
* Fail a fallback document once its body has streamed if a head it streamed
* behind Suspense hit a `dynamic = "error"` access error. Inside a Suspense
* boundary, React would only report it and finish the document, so the 404
* could be served, and stored, where Next.js fails the render. An errored body
* reaches the client truncated and is never written to the cache.
*/
function failOnLateAccessError(response, accessErrors) {
	if (accessErrors.length === 0 || !response.body) return response;
	const body = response.body.pipeThrough(new TransformStream({ async flush() {
		for (const accessError of await Promise.all(accessErrors)) if (accessError) throw accessError;
	} }));
	const wrapped = new Response(body, {
		headers: response.headers,
		status: response.status,
		statusText: response.statusText
	});
	copyLinkHeaderProvenance(response.headers, wrapped.headers);
	return wrapped;
}
const DEFAULT_GLOBAL_ERROR_COMPONENT = DefaultGlobalError;
function getDefaultExport(module) {
	return module?.default ?? null;
}
function resolveHttpAccessBoundaryTreePosition(route, boundaryModule, statusCode) {
	if (!route || !boundaryModule) return null;
	const routeBoundary = statusCode === 403 ? route.forbidden : statusCode === 401 ? route.unauthorized : route.notFound;
	const layoutBoundaries = statusCode === 403 ? route.forbiddens : statusCode === 401 ? route.unauthorizeds : route.notFounds;
	if (boundaryModule === routeBoundary && statusCode === 404) return route.notFoundTreePosition ?? null;
	if (boundaryModule === routeBoundary && statusCode === 403) return route.forbiddenTreePosition ?? null;
	if (boundaryModule === routeBoundary && statusCode === 401) return route.unauthorizedTreePosition ?? null;
	for (let index = (layoutBoundaries?.length ?? 0) - 1; index >= 0; index--) if (layoutBoundaries?.[index] === boundaryModule) return route.layoutTreePositions?.[index] ?? null;
	const segmentIndex = (statusCode === 403 ? route.segmentForbiddens : statusCode === 401 ? route.segmentUnauthorizeds : route.segmentNotFounds)?.lastIndexOf(boundaryModule) ?? -1;
	if (segmentIndex !== -1) return (statusCode === 403 ? route.segmentForbiddenTreePositions : statusCode === 401 ? route.segmentUnauthorizedTreePositions : route.segmentNotFoundTreePositions)?.[segmentIndex] ?? null;
	return null;
}
function wrapRenderedBoundaryElement(options) {
	return wrapAppPageBoundaryElement({
		element: options.element,
		getDefaultExport,
		globalErrorComponent: getDefaultExport(options.globalErrorModule),
		includeGlobalErrorBoundary: options.includeGlobalErrorBoundary,
		isRscRequest: options.isRscRequest,
		layoutModules: options.layoutModules,
		layoutTreePositions: options.layoutTreePositions,
		makeThenableParams: options.makeThenableParams,
		matchedParams: options.matchedParams,
		renderErrorBoundary(GlobalErrorComponent, children) {
			return createElement(GlobalErrorBoundary, {
				fallback: DEFAULT_GLOBAL_ERROR_COMPONENT,
				wrapsGlobalErrorBoundary: true,
				children: createElement(ErrorBoundary, {
					fallback: GlobalErrorComponent,
					isGlobalErrorBoundary: true,
					children
				})
			});
		},
		renderLayout(LayoutComponent, children, asyncParams) {
			return createElement(LayoutComponent, withUseCacheLayoutMarker(LayoutComponent, {
				children,
				params: asyncParams
			}));
		},
		renderLayoutSegmentProvider(segmentMap, children) {
			return createElement(LayoutSegmentProvider, { segmentMap }, children);
		},
		resolveChildSegments: options.resolveChildSegments,
		routeSegments: options.routeSegments ?? [],
		skipLayoutWrapping: options.skipLayoutWrapping
	});
}
function createAppPageBoundaryLayoutEntries(route, layoutModules) {
	if (!route || layoutModules.length === 0) return [];
	return createAppPageLayoutEntries({
		errors: route.errors,
		layoutTreePositions: route.layoutTreePositions,
		layouts: layoutModules,
		notFounds: null,
		routeSegments: route.routeSegments
	});
}
function resolveHttpAccessFallbackHeadRouteSegments(route, layoutModules) {
	if (!route?.routeSegments) return;
	if (!route.layouts || layoutModules.length >= route.layouts.length) return route.routeSegments;
	const lastIncludedLayoutIndex = layoutModules.length - 1;
	if (lastIncludedLayoutIndex < 0) return [];
	const segmentCount = route.layoutTreePositions?.[lastIncludedLayoutIndex] ?? 0;
	return route.routeSegments.slice(0, segmentCount);
}
function resolveHttpAccessFallbackHeadLayoutTreePositions(route, layoutModules) {
	if (!route?.layouts || layoutModules.length >= route.layouts.length) return route?.layoutTreePositions;
	return route.layoutTreePositions?.slice(0, layoutModules.length);
}
function createAppPageBoundaryRscPayload(options) {
	const routeId = AppElementsWire.encodeRouteId(options.pathname, null);
	const layoutEntries = createAppPageBoundaryLayoutEntries(options.route, options.layoutModules);
	const sourcePageSegments = options.sourcePageSegments ?? options.route?.routeSegments;
	const rootLayoutTreePath = layoutEntries[0]?.treePath ?? options.rootLayoutTreePath ?? null;
	return {
		...AppElementsWire.createMetadataEntries({
			interceptionContext: null,
			layoutIds: layoutEntries.map((entry) => entry.id),
			rootLayoutTreePath,
			routeId,
			sourcePage: sourcePageSegments ? createAppPageSourcePage(sourcePageSegments) : null
		}),
		[AppElementsWire.keys.artifactCompatibility]: createArtifactCompatibilityEnvelope({
			deploymentVersion: process.env.__VINEXT_BUILD_ID ?? null,
			rootBoundaryId: rootLayoutTreePath
		}),
		[routeId]: options.element
	};
}
function renderBoundarySpecialErrorResponse(options, specialError) {
	return buildAppPageSpecialErrorResponse({
		basePath: options.basePath,
		buildRscRedirectFlightStream: (rscOptions) => buildRscRedirectFlightStream({
			renderToReadableStream: options.renderToReadableStream,
			digest: rscOptions.digest
		}),
		clearRequestContext: options.clearRequestContext,
		getAndClearPendingCookies: options.getAndClearPendingCookies,
		isEdgeRuntime: options.isEdgeRuntime,
		isRscRequest: options.isRscRequest,
		middlewareContext: options.middlewareContext,
		serveStreamingMetadata: options.serveStreamingMetadata,
		request: options.request,
		specialError
	});
}
async function renderAppPageBoundaryElementResponse(options) {
	const requestUrl = new URL(options.requestUrl);
	const pathname = requestUrl.pathname;
	const payload = createAppPageBoundaryRscPayload({
		element: options.element,
		layoutModules: options.layoutModules,
		pathname,
		rootLayoutTreePath: options.rootLayoutTreePath,
		route: options.route,
		sourcePageSegments: options.sourcePageSegments
	});
	const baseRscOnErrorHandler = options.createRscOnErrorHandler(pathname, options.routePattern ?? pathname);
	const rscErrorTracker = createAppPageRscErrorTracker(baseRscOnErrorHandler);
	const resolveCapturedSpecialError = (error) => resolveAppPageSpecialError(error) ?? resolveAppPageSpecialError(rscErrorTracker.getCapturedSpecialError());
	const renderSpecialErrorResponse = (specialError) => renderBoundarySpecialErrorResponse(options, specialError);
	const handleSpecialErrors = options.handleSpecialErrors === true;
	let response;
	try {
		response = await renderAppPageBoundaryResponse({
			async createHtmlResponse(rscStream, responseStatus) {
				const fontData = createAppPageFontData({
					getLinks: options.getFontLinks,
					getPreloads: options.getFontPreloads,
					getStyles: options.getFontStyles
				});
				const ssrHandler = await options.loadSsrHandler();
				const onSsrError = options.createRscOnErrorHandler(pathname, options.routePattern ?? pathname, { renderSource: "server-rendering" });
				return renderAppPageHtmlResponse({
					clearRequestContext: options.clearRequestContext,
					fontData,
					fontLinkHeader: options.buildFontLinkHeader(fontData.preloads),
					isCacheCandidate: options.isCacheCandidate,
					isEdgeRuntime: options.isEdgeRuntime,
					middlewareHeaders: options.middlewareContext.headers,
					preloadRoutePattern: options.route ? options.route.pattern : null,
					navigationContext: options.getNavigationContext() ?? {
						pathname,
						searchParams: requestUrl.searchParams,
						params: options.navigationParams ?? options.route?.params ?? {}
					},
					mirrorNextFlight: options.mirrorNextFlight,
					rscStream,
					scriptNonce: options.scriptNonce,
					ssrHandler,
					status: responseStatus,
					initialDevServerError: options.initialDevServerError,
					onSsrError: createAppPageSsrErrorHandler(onSsrError, rscErrorTracker.isCapturedError)
				});
			},
			createRscOnErrorHandler() {
				return rscErrorTracker.onRenderError;
			},
			element: payload,
			isEdgeRuntime: options.isEdgeRuntime,
			isRscRequest: options.isRscRequest,
			middlewareHeaders: options.middlewareContext.headers,
			renderToReadableStream: options.renderToReadableStream,
			status: options.status
		});
	} catch (error) {
		const specialError = handleSpecialErrors ? resolveCapturedSpecialError(error) : null;
		if (specialError !== null) return renderSpecialErrorResponse(specialError);
		throw error;
	}
	if (!handleSpecialErrors) return response;
	if (options.isRscRequest && response.body) {
		const bufferedStream = await bufferAppPageBinaryStream(response.body);
		response = new Response(bufferedStream, {
			status: response.status,
			headers: response.headers
		});
	}
	const specialError = resolveCapturedSpecialError();
	if (!specialError) return response;
	if (response.body) try {
		await response.body.cancel();
	} catch {}
	return renderSpecialErrorResponse(specialError);
}
async function renderAppPageHttpAccessFallback(options) {
	const resolvedBoundaryModule = resolveAppPageHttpAccessBoundaryModule({
		rootForbiddenModule: options.rootForbiddenModule,
		rootNotFoundModule: options.rootNotFoundModule,
		rootUnauthorizedModule: options.rootUnauthorizedModule,
		routeForbiddenModule: options.route?.forbidden,
		routeNotFoundModule: options.route?.notFound,
		routeUnauthorizedModule: options.route?.unauthorized,
		statusCode: options.statusCode
	});
	const boundaryModule = options.boundaryModule ?? resolvedBoundaryModule;
	const boundaryComponent = options.boundaryComponent ?? getDefaultExport(boundaryModule);
	if (!boundaryComponent) return null;
	const layoutModules = options.layoutModules ?? options.route?.layouts ?? options.rootLayouts;
	const pathname = new URL(options.requestUrl).pathname;
	const routePathname = options.routePathname ?? stripBasePath(pathname, options.basePath ?? "");
	const headBoundaryModule = options.headBoundaryModule ?? boundaryModule;
	const headLayoutModules = options.headLayoutModules ?? layoutModules;
	const routeSegments = resolveHttpAccessFallbackHeadRouteSegments(options.route, headLayoutModules);
	const fallbackRouteSegments = routeSegments ?? [];
	let head;
	let streamedRouteMetadata = null;
	let streamedConventionHead = null;
	const lateAccessErrors = [];
	try {
		if ([
			401,
			403,
			404
		].includes(options.statusCode)) {
			const boundaryTreePosition = resolveHttpAccessBoundaryTreePosition(options.route, headBoundaryModule, options.statusCode);
			const boundaryRouteSegments = (options.route?.routeSegments ?? fallbackRouteSegments).slice(0, boundaryTreePosition ?? 0);
			const boundaryParams = boundaryTreePosition == null ? {} : resolveAppPageSegmentParams(boundaryRouteSegments, boundaryTreePosition, options.matchedParams);
			const intercept = options.intercept;
			const isSiblingIntercept = intercept?.interceptSlotKey === "__vinext_page_intercept" && intercept.interceptPage != null;
			const effectiveParams = isSiblingIntercept ? intercept.interceptParams ?? options.matchedParams : options.matchedParams;
			const slotParams = resolveSlotParamOverrides({ slots: options.route?.slots ?? null }, routePathname);
			const parallelBranches = resolveActiveParallelRouteHeadInputs({
				interceptBranchSegments: intercept?.interceptBranchSegments ?? null,
				interceptLayouts: intercept?.interceptLayouts ?? null,
				interceptLayoutSegments: intercept?.interceptLayoutSegments ?? null,
				interceptNotFoundBranchSegments: intercept?.interceptNotFoundBranchSegments ?? null,
				interceptNotFound: intercept?.interceptNotFound ?? null,
				interceptNotFoundTreePosition: intercept?.interceptNotFoundTreePosition ?? null,
				interceptPage: intercept?.interceptPage ?? null,
				interceptParams: intercept?.interceptParams ?? null,
				interceptSlotKey: intercept?.interceptSlotKey ?? null,
				interceptSourcePageSegments: intercept?.interceptSourcePageSegments ?? null,
				layoutTreePositions: options.route?.layoutTreePositions,
				params: options.matchedParams,
				routeSegments: fallbackRouteSegments,
				slotParams,
				slots: options.route?.slots ?? null
			});
			const resolvePrimaryParallelBranch = (segments) => isSiblingIntercept ? {
				head: {
					layoutModules: intercept?.interceptLayouts ?? [],
					layoutParams: (intercept?.interceptLayoutSegments ?? []).map((layoutSegments) => resolveAppPageBranchParams(intercept?.interceptBranchSegments ?? layoutSegments, layoutSegments.length, effectiveParams, layoutSegments)),
					layoutsBesidePage: resolveInterceptLayoutsBesidePage(intercept?.interceptLayoutSegments, intercept?.interceptBranchSegments),
					pageModule: intercept?.interceptPage ?? null,
					params: effectiveParams,
					routeSegments: intercept?.interceptSourcePageSegments ?? segments
				},
				...intercept?.interceptNotFound ? {
					notFoundModule: intercept.interceptNotFound,
					notFoundModuleRouteSegments: (intercept.interceptNotFoundBranchSegments ?? intercept.interceptSourcePageSegments ?? segments).slice(0, intercept.interceptNotFoundTreePosition ?? 0),
					notFoundParams: resolveAppPageBranchParams(intercept.interceptNotFoundBranchSegments ?? intercept.interceptBranchSegments ?? segments, intercept.interceptNotFoundTreePosition ?? 0, effectiveParams)
				} : {},
				ownerTreePosition: segments.length
			} : null;
			const primaryParallelBranch = resolvePrimaryParallelBranch(fallbackRouteSegments);
			const fallbackHeadOptions = {
				boundaryModule: headBoundaryModule,
				boundaryParams,
				boundaryRouteSegments,
				branchNotFoundConventions: options.statusCode === 404,
				errorConvention: options.statusCode === 403 ? "forbidden" : options.statusCode === 401 ? "unauthorized" : "not-found",
				layoutModules: headLayoutModules,
				layoutTreePositions: resolveHttpAccessFallbackHeadLayoutTreePositions(options.route, headLayoutModules),
				parallelBranches,
				params: options.matchedParams,
				primaryParallelBranch,
				routeSegments
			};
			const startConventionHead = ({ errorShell = false } = {}) => {
				const settle = (branch) => errorShell ? branch.catch((error) => {
					if (isStaticGenerationAccessError(error)) throw error;
					return null;
				}) : branch;
				const metadata = settle(resolveHttpAccessFallbackMetadata({
					applyFileBasedMetadata: options.applyFileBasedMetadata,
					basePath: options.basePath ?? "",
					...fallbackHeadOptions,
					metadataRoutes: options.metadataRoutes,
					routePath: options.route?.pattern ?? pathname
				}));
				const viewport = settle(resolveHttpAccessFallbackViewport(fallbackHeadOptions));
				metadata.catch(() => null);
				viewport.catch(() => null);
				return {
					metadata,
					viewport
				};
			};
			const resolveConventionHead = async (settings) => {
				const conventionHead = startConventionHead(settings);
				const [metadata, viewport] = await Promise.all([conventionHead.metadata, conventionHead.viewport]);
				return {
					metadata,
					viewport
				};
			};
			const route = options.route;
			const routeHead = options.routeHead;
			if (routeHead && route) {
				const prepareRouteHead = () => {
					if (routeHead.prepared) return routeHead.prepared;
					const fullRouteSegments = route.routeSegments ?? [];
					const routePrimaryParallelBranch = resolvePrimaryParallelBranch(fullRouteSegments);
					const sourceParallelBranches = resolveActiveParallelRouteHeadInputs({
						layoutTreePositions: route.layoutTreePositions,
						params: options.matchedParams,
						routeSegments: fullRouteSegments,
						slotParams,
						slots: route.slots ?? null
					});
					const interceptSlotKey = intercept?.interceptPage != null && !isSiblingIntercept ? intercept.interceptSlotKey ?? null : null;
					const routeParallelBranches = interceptSlotKey === null || slotInterceptKeepsSourceHead({
						interceptSlotKey,
						route,
						sourceParallelRoutes: sourceParallelBranches
					}) ? sourceParallelBranches : resolveActiveParallelRouteHeadInputs({
						interceptBranchSegments: intercept?.interceptBranchSegments ?? null,
						interceptLayouts: intercept?.interceptLayouts ?? null,
						interceptLayoutSegments: intercept?.interceptLayoutSegments ?? null,
						interceptNotFoundBranchSegments: intercept?.interceptNotFoundBranchSegments ?? null,
						interceptNotFound: intercept?.interceptNotFound ?? null,
						interceptNotFoundTreePosition: intercept?.interceptNotFoundTreePosition ?? null,
						interceptPage: intercept?.interceptPage ?? null,
						interceptParams: intercept?.interceptParams ?? null,
						interceptSlotKey,
						interceptSourcePageSegments: intercept?.interceptSourcePageSegments ?? null,
						layoutTreePositions: route.layoutTreePositions,
						params: options.matchedParams,
						routeSegments: fullRouteSegments,
						slotParams,
						slots: route.slots ?? null
					});
					const routeLayoutModules = route.layouts ?? options.rootLayouts;
					const headOptions = {
						applyFileBasedMetadata: options.applyFileBasedMetadata,
						basePath: options.basePath ?? "",
						layoutModules: routeLayoutModules,
						layoutTreePositions: route.layoutTreePositions,
						metadataRoutes: options.metadataRoutes,
						pageModule: isSiblingIntercept ? null : route.page ?? null,
						parallelRoutes: [...routePrimaryParallelBranch ? [routePrimaryParallelBranch.head] : [], ...routeParallelBranches.map((branch) => branch.head)],
						params: effectiveParams,
						routePath: route.pattern ?? pathname,
						routeSegments: route.routeSegments ?? null,
						searchParams: routeHead.searchParams,
						searchParamsObserver: createAppPageMetadataSearchParamsObserver(routeHead.observeSearchParams)
					};
					return {
						...recoverAppPageRouteHead(prepareAppPageHead(headOptions), {
							applyFileBasedMetadata: options.applyFileBasedMetadata,
							basePath: options.basePath ?? "",
							metadataRoutes: options.metadataRoutes,
							resolvePlanOptions: () => createRouteNotFoundHeadPlanOptions({
								parallelBranches: routeParallelBranches,
								params: effectiveParams,
								primaryParallelBranch: routePrimaryParallelBranch,
								rootNotFoundModule: options.rootNotFoundModule,
								route: {
									...route,
									layouts: routeLayoutModules
								}
							}),
							routePath: route.pattern ?? pathname
						}),
						metadataPlacement: routeHead.streamMetadata && hasAppPageDynamicMetadata(headOptions) ? "body" : "head"
					};
				};
				const routeHeadResult = prepareRouteHead();
				const throwIfAccessError = async () => {
					const accessError = await routeHeadResult.accessError;
					if (accessError) throw accessError;
				};
				const conventionHeadBranches = options.isRscRequest ? null : startConventionHead({ errorShell: true });
				const isHtmlLimitedBot = options.serveStreamingMetadata === false;
				let conventionHead = null;
				if (conventionHeadBranches && isHtmlLimitedBot) {
					const [metadata, viewport] = await Promise.all([conventionHeadBranches.metadata, conventionHeadBranches.viewport]);
					conventionHead = {
						metadata,
						viewport
					};
				} else if (conventionHeadBranches) {
					await conventionHeadBranches.viewport;
					streamedConventionHead = conventionHeadBranches.metadata.catch(() => null);
					lateAccessErrors.push(conventionHeadBranches.metadata.then(() => null, (error) => isStaticGenerationAccessError(error) ? error : null));
				}
				if (!options.isRscRequest && routeHeadResult.metadataPlacement === "body") {
					streamedRouteMetadata = routeHeadResult.metadata;
					lateAccessErrors.push(routeHeadResult.accessError);
					head = {
						metadata: null,
						viewport: await routeHeadResult.viewport
					};
				} else {
					const [metadata, viewport] = await Promise.all([
						routeHeadResult.metadata,
						routeHeadResult.viewport,
						throwIfAccessError()
					]);
					head = {
						metadata,
						viewport
					};
				}
				if (conventionHead && !streamedRouteMetadata && isHtmlLimitedBot && (!options.isCacheCandidate || isRenderDynamicLatched())) head = conventionHead;
			} else head = await resolveConventionHead();
		} else head = await resolveAppPageHead({
			applyFileBasedMetadata: options.applyFileBasedMetadata,
			basePath: options.basePath ?? "",
			layoutModules: headLayoutModules,
			layoutTreePositions: resolveHttpAccessFallbackHeadLayoutTreePositions(options.route, headLayoutModules),
			metadataRoutes: options.metadataRoutes,
			pageModule: headBoundaryModule,
			params: options.matchedParams,
			routePath: options.route?.pattern ?? pathname,
			routeSegments
		});
	} catch (error) {
		const specialError = resolveAppPageSpecialError(error);
		if (specialError) return renderBoundarySpecialErrorResponse(options, specialError);
		throw error;
	}
	const { metadata, viewport } = head;
	const headElements = [createElement("meta", {
		charSet: "utf-8",
		key: "charset"
	}), createElement("meta", {
		key: "robots",
		name: "robots",
		content: "noindex"
	})];
	if (metadata) headElements.push(createElement(MetadataHead, {
		key: "metadata",
		metadata,
		pathname: routePathname,
		trailingSlash: options.trailingSlash
	}));
	if (viewport) headElements.push(createElement(ViewportHead, {
		key: "viewport",
		viewport
	}));
	const bodyElements = [];
	if (streamedRouteMetadata) bodyElements.push(createElement("div", {
		hidden: true,
		key: "streamed-metadata"
	}, createElement(Suspense, { fallback: null }, createElement(AppPageBoundaryStreamedMetadata, {
		metadata: streamedRouteMetadata,
		pathname: routePathname,
		scriptNonce: options.scriptNonce,
		trailingSlash: options.trailingSlash
	}))));
	if (streamedConventionHead) bodyElements.push(createElement("div", {
		hidden: true,
		key: "error-shell-metadata"
	}, createElement(Suspense, { fallback: null }, createElement(AppPageBoundarySettledHead, { head: streamedConventionHead }))));
	const skipLayoutWrapping = options.skipLayoutWrapping ?? false;
	const element = wrapRenderedBoundaryElement({
		element: createElement(Fragment, null, ...headElements, createElement(boundaryComponent), ...bodyElements),
		globalErrorModule: options.globalErrorModule,
		includeGlobalErrorBoundary: true,
		isRscRequest: options.isRscRequest,
		layoutModules,
		layoutTreePositions: options.route?.layoutTreePositions,
		makeThenableParams: options.makeThenableParams,
		matchedParams: options.matchedParams,
		resolveChildSegments: options.resolveChildSegments,
		routeSegments: options.route?.routeSegments,
		skipLayoutWrapping
	});
	return failOnLateAccessError(await renderAppPageBoundaryElementResponse({
		...options,
		element,
		handleSpecialErrors: true,
		layoutModules: skipLayoutWrapping ? [] : layoutModules,
		mirrorNextFlight: true,
		navigationParams: options.matchedParams,
		route: skipLayoutWrapping ? null : options.route,
		routePattern: options.route?.pattern,
		status: options.statusCode
	}), lateAccessErrors);
}
async function renderAppPageErrorBoundary(options) {
	const errorBoundary = resolveAppPageErrorBoundary({
		getDefaultExport,
		errorModules: options.route?.errorPaths,
		globalErrorModule: options.globalErrorModule,
		layoutErrorModules: options.route?.errors,
		pageErrorModule: options.route?.error
	});
	if (!errorBoundary.component) return null;
	const rawError = options.error instanceof Error ? options.error : new Error(String(options.error));
	rewriteClientHookError(rawError);
	const errorObject = options.errorOrigin === "ssr" ? rawError : options.sanitizeErrorForClient(rawError);
	const matchedParams = options.matchedParams ?? options.route?.params ?? {};
	const layoutModules = options.route?.layouts ?? options.rootLayouts;
	const pathname = new URL(options.requestUrl).pathname;
	const headElements = [createElement("meta", {
		charSet: "utf-8",
		key: "charset"
	})];
	if (!errorBoundary.isGlobalError) try {
		const { metadata, viewport } = await resolveAppPageHead({
			applyFileBasedMetadata: options.applyFileBasedMetadata,
			basePath: options.basePath ?? "",
			fallbackOnFileMetadataError: true,
			layoutModules,
			layoutTreePositions: options.route?.layoutTreePositions,
			metadataRoutes: options.metadataRoutes,
			params: matchedParams,
			routePath: options.route?.pattern ?? pathname,
			routeSegments: options.route?.routeSegments
		});
		if (metadata) headElements.push(createElement(MetadataHead, {
			key: "metadata",
			metadata,
			pathname,
			trailingSlash: options.trailingSlash
		}));
		headElements.push(createElement(ViewportHead, {
			key: "viewport",
			viewport
		}));
	} catch (error) {
		console.error(`[vinext] App page error boundary head resolution failed for ${options.route?.pattern ?? pathname}:`, error);
	}
	const buildElement = (BoundaryComponent) => {
		const serializedError = {
			digest: "digest" in errorObject ? String(errorObject.digest) : void 0,
			message: errorObject.message,
			name: errorObject.name,
			stack: process.env.NODE_ENV !== "production" ? errorObject.stack : void 0
		};
		const boundaryElement = errorBoundary.isGlobalError && BoundaryComponent !== DEFAULT_GLOBAL_ERROR_COMPONENT ? createElement(SerializedErrorBoundary, {
			error: serializedError,
			fallback: BoundaryComponent
		}) : createElement(BoundaryComponent, { error: errorObject });
		return wrapRenderedBoundaryElement({
			element: createElement(Fragment, null, ...headElements, errorBoundary.isGlobalError ? createElement(GlobalErrorBoundary, {
				fallback: DEFAULT_GLOBAL_ERROR_COMPONENT,
				children: boundaryElement
			}) : boundaryElement),
			globalErrorModule: options.globalErrorModule,
			includeGlobalErrorBoundary: !errorBoundary.isGlobalError,
			isRscRequest: options.isRscRequest,
			layoutModules,
			layoutTreePositions: options.route?.layoutTreePositions,
			makeThenableParams: options.makeThenableParams,
			matchedParams,
			resolveChildSegments: options.resolveChildSegments,
			routeSegments: options.route?.routeSegments,
			skipLayoutWrapping: errorBoundary.isGlobalError
		});
	};
	const isErrorStatus = errorBoundary.isGlobalError || !options.isRscRequest;
	const renderWith = async (BoundaryComponent) => {
		const response = await renderAppPageBoundaryElementResponse({
			...options,
			element: buildElement(BoundaryComponent),
			initialDevServerError: rawError,
			layoutModules,
			navigationParams: matchedParams,
			route: options.route,
			routePattern: options.route?.pattern,
			status: isErrorStatus ? 500 : 200
		});
		if (isErrorStatus) applyCdnResponseHeaders(response.headers, { cacheControl: NEVER_CACHE_CONTROL });
		return response;
	};
	try {
		return await renderWith(errorBoundary.component);
	} catch (renderError) {
		if (errorBoundary.isGlobalError && !isNavigationSignalError(renderError) && !resolveAppPageSpecialError(renderError)) {
			console.error(`[vinext] global-error.tsx threw while rendering for ${options.route?.pattern ?? pathname}; falling back to the built-in default global-error:`, renderError);
			return renderWith(DEFAULT_GLOBAL_ERROR_COMPONENT);
		}
		throw renderError;
	}
}
//#endregion
export { renderAppPageErrorBoundary, renderAppPageHttpAccessFallback };
