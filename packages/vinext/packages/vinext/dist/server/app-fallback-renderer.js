import { runOutsideRequestScopes } from "../shims/internal/als-registry.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
import { renderAppPageErrorBoundary, renderAppPageHttpAccessFallback } from "./app-page-boundary-render.js";
import { DEFAULT_GLOBAL_ERROR_MODULE } from "./default-global-error-module.js";
import { DEFAULT_GLOBAL_NOT_FOUND_MODULE, withDefaultLayout } from "./default-global-not-found-module.js";
import { DEFAULT_NOT_FOUND_MODULE } from "./default-http-access-fallback-modules.js";
import { shouldServeStreamingMetadata } from "./streaming-metadata.js";
//#region src/server/app-fallback-renderer.ts
const EMPTY_MW_CTX = {
	headers: null,
	status: null
};
function createAppFallbackRenderer(options) {
	const { applyFileBasedMetadata, basePath = "", htmlLimitedBots, clearRequestContext, createRscOnErrorHandler: buildRscOnErrorHandler, fontProviders, getAndClearPendingCookies, getNavigationContext, globalErrorModule, globalNotFoundEnabled = false, appNotFoundModule = null, hasAppRootLayout = true, loadGlobalNotFoundModule, makeThenableParams, metadataRoutes, resolveChildSegments, rootBoundaries, rscRenderer, sanitizer, ssrLoader, trailingSlash } = options;
	const { rootForbiddenModule, rootLayouts, rootNotFoundModule, rootUnauthorizedModule } = rootBoundaries;
	const standaloneAppNotFoundModule = appNotFoundModule && withDefaultLayout(appNotFoundModule);
	const effectiveGlobalErrorModule = globalErrorModule ?? DEFAULT_GLOBAL_ERROR_MODULE;
	const effectiveRootNotFoundModule = rootNotFoundModule ?? DEFAULT_NOT_FOUND_MODULE;
	let globalNotFoundModulePromise = null;
	function resolveGlobalNotFoundModule() {
		if (!loadGlobalNotFoundModule) return null;
		if (globalNotFoundModulePromise === null) globalNotFoundModulePromise = shareIsolatePromise(runOutsideRequestScopes(() => Promise.resolve().then(loadGlobalNotFoundModule)));
		return globalNotFoundModulePromise;
	}
	return {
		async renderHttpAccessFallback(route, statusCode, isRscRequest, request, opts, scriptNonce, middlewareContext, callContext) {
			const serveStreamingMetadata = shouldServeStreamingMetadata(request.headers.get("user-agent") ?? "", htmlLimitedBots);
			const useGlobalNotFound = statusCode === 404 && globalNotFoundEnabled && !route && !opts?.boundaryComponent;
			const useStandaloneNotFound = useGlobalNotFound || statusCode === 404 && !route && !hasAppRootLayout && !opts?.boundaryComponent;
			if (useGlobalNotFound && loadGlobalNotFoundModule) {
				const globalNotFoundModule = await resolveGlobalNotFoundModule();
				const globalNotFoundComponent = globalNotFoundModule?.default ?? null;
				if (globalNotFoundComponent) return renderAppPageHttpAccessFallback({
					applyFileBasedMetadata,
					basePath,
					trailingSlash,
					boundaryComponent: globalNotFoundComponent,
					boundaryModule: globalNotFoundModule ?? null,
					buildFontLinkHeader: fontProviders.buildFontLinkHeader,
					clearRequestContext,
					createRscOnErrorHandler(pathname, routePath, overrides) {
						return buildRscOnErrorHandler(request, pathname, routePath, overrides);
					},
					getFontLinks: fontProviders.getFontLinks,
					getFontPreloads: fontProviders.getFontPreloads,
					getFontStyles: fontProviders.getFontStyles,
					getAndClearPendingCookies,
					getNavigationContext,
					globalErrorModule: effectiveGlobalErrorModule,
					isEdgeRuntime: callContext?.isEdgeRuntime,
					isRscRequest,
					layoutModules: [],
					loadSsrHandler: ssrLoader,
					makeThenableParams,
					matchedParams: opts?.matchedParams ?? {},
					middlewareContext: middlewareContext ?? EMPTY_MW_CTX,
					metadataRoutes,
					request,
					requestUrl: request.url,
					resolveChildSegments,
					rootForbiddenModule: null,
					rootLayouts: [],
					rootNotFoundModule: null,
					rootUnauthorizedModule: null,
					route: null,
					renderToReadableStream: rscRenderer,
					scriptNonce,
					serveStreamingMetadata,
					skipLayoutWrapping: true,
					statusCode
				});
			}
			const routeMissRootNotFoundModule = useStandaloneNotFound ? (useGlobalNotFound ? null : standaloneAppNotFoundModule) ?? DEFAULT_GLOBAL_NOT_FOUND_MODULE : effectiveRootNotFoundModule;
			return renderAppPageHttpAccessFallback({
				applyFileBasedMetadata,
				basePath,
				trailingSlash,
				boundaryComponent: opts?.boundaryComponent ?? null,
				boundaryModule: opts?.boundaryModule ?? null,
				buildFontLinkHeader: fontProviders.buildFontLinkHeader,
				clearRequestContext,
				createRscOnErrorHandler(pathname, routePath, overrides) {
					return buildRscOnErrorHandler(request, pathname, routePath, overrides);
				},
				getFontLinks: fontProviders.getFontLinks,
				getFontPreloads: fontProviders.getFontPreloads,
				getFontStyles: fontProviders.getFontStyles,
				getAndClearPendingCookies,
				getNavigationContext,
				globalErrorModule: effectiveGlobalErrorModule,
				headBoundaryModule: opts?.headBoundaryModule ?? null,
				headLayoutModules: useStandaloneNotFound ? [] : opts?.headLayouts ?? null,
				intercept: opts?.intercept ?? null,
				isCacheCandidate: opts?.isCacheCandidate,
				isEdgeRuntime: callContext?.isEdgeRuntime,
				isRscRequest,
				layoutModules: useStandaloneNotFound ? [] : opts?.layouts ?? null,
				loadSsrHandler: ssrLoader,
				makeThenableParams,
				matchedParams: opts?.matchedParams ?? route?.params ?? {},
				middlewareContext: middlewareContext ?? EMPTY_MW_CTX,
				metadataRoutes,
				request,
				requestUrl: request.url,
				resolveChildSegments,
				rootForbiddenModule,
				rootLayouts: useStandaloneNotFound ? [] : rootLayouts,
				rootLayoutTreePath: useStandaloneNotFound && !hasAppRootLayout ? "/" : null,
				rootNotFoundModule: routeMissRootNotFoundModule,
				rootUnauthorizedModule,
				route: useStandaloneNotFound ? null : route,
				routeHead: opts?.routeHead ?? null,
				routePathname: callContext?.routePathname,
				renderToReadableStream: rscRenderer,
				scriptNonce,
				serveStreamingMetadata,
				skipLayoutWrapping: useGlobalNotFound,
				sourcePageSegments: callContext?.sourcePageSegments,
				statusCode
			});
		},
		renderNotFound(route, isRscRequest, request, matchedParams, scriptNonce, middlewareContext, callContext) {
			return this.renderHttpAccessFallback(route, 404, isRscRequest, request, { matchedParams }, scriptNonce, middlewareContext, callContext);
		},
		renderErrorBoundary(route, error, isRscRequest, request, matchedParams, scriptNonce, middlewareContext, callContext, errorOrigin = "rsc") {
			return renderAppPageErrorBoundary({
				applyFileBasedMetadata,
				basePath,
				trailingSlash,
				buildFontLinkHeader: fontProviders.buildFontLinkHeader,
				clearRequestContext,
				createRscOnErrorHandler(pathname, routePath, overrides) {
					return buildRscOnErrorHandler(request, pathname, routePath, overrides);
				},
				error,
				errorOrigin,
				getFontLinks: fontProviders.getFontLinks,
				getFontPreloads: fontProviders.getFontPreloads,
				getFontStyles: fontProviders.getFontStyles,
				getAndClearPendingCookies,
				getNavigationContext,
				globalErrorModule: effectiveGlobalErrorModule,
				isEdgeRuntime: callContext?.isEdgeRuntime,
				isRscRequest,
				loadSsrHandler: ssrLoader,
				makeThenableParams,
				matchedParams: matchedParams ?? route?.params ?? {},
				middlewareContext: middlewareContext ?? EMPTY_MW_CTX,
				metadataRoutes,
				request,
				requestUrl: request.url,
				resolveChildSegments,
				rootLayouts,
				route,
				renderToReadableStream: rscRenderer,
				sanitizeErrorForClient: sanitizer,
				scriptNonce,
				sourcePageSegments: callContext?.sourcePageSegments
			});
		}
	};
}
//#endregion
export { createAppFallbackRenderer };
