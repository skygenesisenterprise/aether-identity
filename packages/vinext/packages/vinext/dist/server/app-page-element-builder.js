import { isPromiseLike } from "../utils/promise.js";
import { APP_RSC_RENDER_MODE_NAVIGATION } from "./app-rsc-render-mode.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { makeThenableParams } from "../shims/thenable-params.js";
import { withUseCacheLayoutMarker, withUseCachePageMarker } from "../shims/internal/app-page-props-cache-key.js";
import { ClientPageRoot } from "../shims/client-page-root.js";
import { ErrorBoundary, ForbiddenBoundary, NotFoundBoundary, UnauthorizedBoundary } from "../shims/error-boundary.js";
import { APP_PAGE_SEGMENT_KEY, isAppPageRouteGroupSegment, resolveAppPagePatternStateKey, resolveAppPageRouteStateKey, resolveAppPageSemanticSegmentStateKey } from "./app-page-segment-state.js";
import { tagAppPagePageError, tagAppPageSlotError } from "./app-page-execution.js";
import { createAppPageMetadataSearchParamsObserver, makeObservedAppPageSearchParamsThenable } from "./app-page-search-params-observation.js";
import { resolveAppPageBranchParams } from "./app-page-params.js";
import { collectAppPageSearchParams, hasAppPageDynamicMetadata, prepareAppPageHead, resolveActiveParallelRouteHeadInputs, resolveInterceptLayoutsBesidePage, slotInterceptKeepsSourceHead } from "./app-page-head.js";
import { createRouteNotFoundHeadPlanOptions, recoverAppPageRouteHead } from "./app-page-http-access-fallback-metadata.js";
import "./app-rsc-route-matching.js";
import { resolveSlotParamOverrides } from "./app-page-navigation-params.js";
import { createAppPageRenderDependency, invokeAppComponent, isAppClientReference, isAppRenderSuspension, isReactOwnedAppComponent, renderAfterAppDependencies } from "./app-render-dependency.js";
import { sanitizeErrorForClient } from "./app-rsc-errors.js";
import { resolveAppPageModuleTraceSegment, traceCreateComponentTree, traceGetLayoutOrPageModule } from "./app-page-tracing.js";
import { buildAppPageElements, createAppPageSourcePage, createAppPageTreePath, resolveAppPageLoadingModuleAtOrAbove } from "./app-page-route-wiring.js";
import { DEFAULT_GLOBAL_ERROR_MODULE } from "./default-global-error-module.js";
import { shouldServeStreamingMetadata } from "./streaming-metadata.js";
import { createAppPageRenderIdentity } from "./app-page-render-identity.js";
import { Fragment, Suspense, cache, createElement } from "react";
//#region src/server/app-page-element-builder.ts
/**
* A sibling intercepting page that renders beside its intercepting layouts,
* as Next.js renders each segment. The source route's layouts wait for the
* page, so `Starter` invokes it ahead of the layouts, even when one of them
* never renders its children, and `Outlet` renders its result where the
* innermost layout renders its children.
*/
function createSiblingInterceptPageSlot(invokePage, releaseRenderDependency) {
	let outcome = null;
	function Starter() {
		try {
			const result = invokePage();
			if (isPromiseLike(result)) Promise.resolve(result).catch(() => {});
			outcome = { result };
		} catch (error) {
			if (!isAppRenderSuspension(error)) outcome = { error };
			else {
				Promise.resolve().then(releaseRenderDependency);
				outcome = { suspended: true };
			}
		}
		return null;
	}
	function readOutcome(current) {
		if ("error" in current) throw current.error;
		return "result" in current ? current.result : invokePage();
	}
	function Outlet() {
		return outcome ? readOutcome(outcome) : invokePage();
	}
	return {
		Outlet,
		Starter
	};
}
/** How many leading layouts two branches of one slot have in common. */
function countSharedLeadingLayouts(visibleLayouts, hiddenLayouts) {
	const visible = visibleLayouts ?? [];
	const hidden = hiddenLayouts ?? [];
	let count = 0;
	while (count < visible.length && count < hidden.length && visible[count] === hidden[count]) count++;
	return count;
}
async function AppPageInterceptMetadataOutlet(props) {
	return props.resolveHead().interceptOutlet;
}
AppPageInterceptMetadataOutlet.displayName = "Vinext.InterceptMetadataOutlet";
function resolveInterceptLayoutParams(branchSegments, layoutSegments, params) {
	return resolveAppPageBranchParams(branchSegments, layoutSegments.length, params, layoutSegments);
}
function traceAppPageLayoutModules(modules, routeSegments, treePositions) {
	for (const [index, module] of modules.entries()) {
		if (!module) continue;
		traceGetLayoutOrPageModule(resolveAppPageModuleTraceSegment(routeSegments, treePositions?.[index] ?? 0), () => module);
	}
}
function resolveInterceptLayoutTraceSegment(branchSegments, layoutSegments) {
	return resolveAppPageModuleTraceSegment(branchSegments ?? layoutSegments, layoutSegments.length);
}
function traceAppPageInterceptLayoutModules(modules, branchSegments, layoutSegments) {
	for (const [index, module] of (modules ?? []).entries()) {
		if (!module) continue;
		traceGetLayoutOrPageModule(resolveInterceptLayoutTraceSegment(branchSegments, layoutSegments?.[index] ?? []), () => module);
	}
}
/**
* Build the App Router element tree for a matched route.
*
* This is the central element-construction path for the App Router RSC
* handler. It resolves page head metadata (including parallel route metadata),
* creates the page React element, and wires it into the nested layout +
* boundary tree via {@link buildAppPageElements}.
*
* The function is extracted from the generated RSC entry template so it can
* be unit-tested independently of the code-generation machinery.
*
* Next.js equivalent: the component tree construction in
* {@link https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx|create-component-tree.tsx}
* and the page head resolution in
* {@link https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-metadata.tsx|create-metadata.tsx}.
*/
async function buildPageElements(options) {
	const { route, params, routePath, displayPathname = routePath, pageRequest, globalErrorModule, rootNotFoundModule, rootForbiddenModule, rootUnauthorizedModule, metadataRoutes } = options;
	const slotParamOverrides = resolveSlotParamOverrides(route, routePath);
	const { opts, searchParams, isRscRequest, mountedSlotsHeader, renderMode = APP_RSC_RENDER_MODE_NAVIGATION, observeMetadataSearchParamsAccess = false, observePageSearchParamsAccess = false, isForceStatic = false, isUncacheableRender = false, routeTreeOnlyPrefetchShell = false, mountedLayouts = null, serveStreamingMetadata, placeStreamedMetadataInHead = false, isProduction = process.env.NODE_ENV === "production", onHeadPrepared } = pageRequest;
	const pageModule = route.page;
	const isSiblingIntercept = opts?.interceptSlotKey === "__vinext_page_intercept" && !!opts?.interceptPage;
	const effectivePageModule = isSiblingIntercept ? opts.interceptPage : pageModule;
	const EffectivePageComponent = effectivePageModule?.default;
	const effectiveParams = isSiblingIntercept ? opts.interceptParams ?? params : params;
	const sourcePageSegments = isSiblingIntercept ? opts?.interceptSourcePageSegments : route.routeSegments;
	const semanticPageIdentity = isSiblingIntercept ? route.ids?.route && opts?.interceptGraphId && opts.interceptTargetPatternParts ? {
		boundSegmentKey: resolveAppPagePatternStateKey(opts.interceptTargetPatternParts, effectiveParams),
		interceptionGraphId: opts.interceptGraphId,
		sourceBoundSegmentKey: resolveAppPageRouteStateKey(route.routeSegments ?? [], params),
		sourceRouteGraphId: route.ids.route
	} : null : void 0;
	const hasPageModule = !!pageModule;
	const renderIdentity = createAppPageRenderIdentity({
		displayPathname,
		matchedRoutePathname: routePath,
		targetMatchedPathname: routePath,
		interceptionContext: opts?.interceptionContext ?? null,
		interceptSourceMatchedUrl: opts?.interceptSourceMatchedUrl ?? null,
		interceptSlotId: isSiblingIntercept ? null : opts?.interceptSlotId ?? null
	});
	if ((hasPageModule || isSiblingIntercept) && !EffectivePageComponent) {
		let noExportRootLayout = null;
		const noExportLayoutIds = route.layouts.map((_, index) => AppElementsWire.encodeLayoutId(createAppPageTreePath(route.routeSegments, route.layoutTreePositions?.[index] ?? 0)));
		if (route.layouts?.length > 0) {
			const treePosition = route.layoutTreePositions?.[0] ?? 0;
			noExportRootLayout = createAppPageTreePath(route.routeSegments, treePosition);
		}
		return traceCreateComponentTree(() => {
			traceGetLayoutOrPageModule(APP_PAGE_SEGMENT_KEY, () => effectivePageModule);
			traceAppPageLayoutModules(route.layouts, route.routeSegments ?? [], route.layoutTreePositions);
			if (isSiblingIntercept) traceAppPageInterceptLayoutModules(opts?.interceptLayouts, opts?.interceptBranchSegments, opts?.interceptLayoutSegments);
			return {
				...AppElementsWire.createMetadataEntries({
					interception: renderIdentity.interception,
					interceptionContext: renderIdentity.interceptionContext,
					layoutIds: noExportLayoutIds,
					rootLayoutTreePath: noExportRootLayout,
					routeId: renderIdentity.routeId,
					sourcePage: createAppPageSourcePage(sourcePageSegments)
				}),
				[renderIdentity.routeId]: createElement("div", null, "Page has no default export")
			};
		});
	}
	const activeParallelRouteHeadInputs = resolveActiveParallelRouteHeadInputs({
		interceptBranchSegments: opts?.interceptBranchSegments ?? null,
		interceptLayouts: opts?.interceptLayouts ?? null,
		interceptLayoutSegments: opts?.interceptLayoutSegments ?? null,
		interceptNotFoundBranchSegments: opts?.interceptNotFoundBranchSegments ?? null,
		interceptNotFound: opts?.interceptNotFound ?? null,
		interceptNotFoundTreePosition: opts?.interceptNotFoundTreePosition ?? null,
		interceptPage: opts?.interceptPage ?? null,
		interceptParams: opts?.interceptParams ?? null,
		interceptSlotKey: opts?.interceptSlotKey ?? null,
		interceptSourcePageSegments: opts?.interceptSourcePageSegments ?? null,
		layoutTreePositions: route.layoutTreePositions,
		params,
		routeSegments: route.routeSegments ?? [],
		slotParams: slotParamOverrides,
		slots: route.slots ?? null
	});
	const primaryParallelRouteHeadInput = isSiblingIntercept ? {
		head: {
			layoutModules: opts?.interceptLayouts ?? [],
			layoutParams: (opts?.interceptLayoutSegments ?? []).map((segments) => resolveInterceptLayoutParams(opts?.interceptBranchSegments ?? segments, segments, effectiveParams)),
			layoutsBesidePage: resolveInterceptLayoutsBesidePage(opts?.interceptLayoutSegments, opts?.interceptBranchSegments),
			pageModule: effectivePageModule ?? null,
			params: effectiveParams,
			routeSegments: opts?.interceptSourcePageSegments ?? route.routeSegments ?? []
		},
		...opts?.interceptNotFound ? {
			notFoundModule: opts.interceptNotFound,
			notFoundModuleRouteSegments: (opts.interceptNotFoundBranchSegments ?? opts.interceptSourcePageSegments ?? route.routeSegments ?? []).slice(0, opts.interceptNotFoundTreePosition ?? 0),
			notFoundParams: resolveAppPageBranchParams(opts.interceptNotFoundBranchSegments ?? opts.interceptBranchSegments ?? route.routeSegments ?? [], opts.interceptNotFoundTreePosition ?? 0, effectiveParams)
		} : {},
		ownerTreePosition: route.routeSegments?.length ?? 0
	} : null;
	const interceptSlotKey = opts?.interceptPage != null && !isSiblingIntercept ? opts?.interceptSlotKey ?? null : null;
	const sourceParallelRouteInputs = interceptSlotKey ? resolveActiveParallelRouteHeadInputs({
		layoutTreePositions: route.layoutTreePositions,
		params,
		routeSegments: route.routeSegments ?? [],
		slotParams: slotParamOverrides,
		slots: route.slots ?? null
	}) : null;
	const keepsSourceHead = interceptSlotKey !== null && sourceParallelRouteInputs !== null && slotInterceptKeepsSourceHead({
		interceptSlotKey,
		route,
		sourceParallelRoutes: sourceParallelRouteInputs
	});
	const headParallelRouteInputs = keepsSourceHead && sourceParallelRouteInputs ? sourceParallelRouteInputs : activeParallelRouteHeadInputs;
	const parallelRoutes = [...primaryParallelRouteHeadInput ? [primaryParallelRouteHeadInput.head] : [], ...headParallelRouteInputs.map((input) => input.head)];
	const interceptHeadInput = keepsSourceHead && interceptSlotKey ? activeParallelRouteHeadInputs.find((input) => input.slotKey === interceptSlotKey) : void 0;
	const interceptSlotIndex = interceptHeadInput ? headParallelRouteInputs.findIndex((input) => input.slotKey === interceptSlotKey) : -1;
	const hiddenParallelRoutes = interceptHeadInput ? [{
		parallelRouteIndex: interceptSlotIndex === -1 ? -1 : interceptSlotIndex + (primaryParallelRouteHeadInput ? 1 : 0),
		route: interceptHeadInput.head,
		sharedLayoutCount: interceptSlotIndex === -1 ? 0 : countSharedLeadingLayouts(headParallelRouteInputs[interceptSlotIndex].head.layoutModules, interceptHeadInput.head.layoutModules)
	}] : null;
	const outletSlotIndex = interceptSlotKey !== null && !keepsSourceHead ? headParallelRouteInputs.findIndex((input) => input.slotKey === interceptSlotKey) : -1;
	const outletParallelRouteIndex = outletSlotIndex === -1 ? null : outletSlotIndex + (primaryParallelRouteHeadInput ? 1 : 0);
	const metadataSearchParamsObserver = createAppPageMetadataSearchParamsObserver(observeMetadataSearchParamsAccess);
	const headOptions = {
		applyFileBasedMetadata: options.applyFileBasedMetadata,
		basePath: options.basePath ?? "",
		hiddenParallelRoutes,
		layoutModules: route.layouts,
		layoutTreePositions: route.layoutTreePositions,
		metadataRoutes,
		outletParallelRouteIndex,
		pageModule: isSiblingIntercept ? null : effectivePageModule ?? null,
		parallelRoutes,
		params: effectiveParams,
		routePath: route.pattern,
		routeSegments: route.routeSegments ?? null,
		searchParams,
		searchParamsObserver: metadataSearchParamsObserver
	};
	const hasDynamicMetadata = hasAppPageDynamicMetadata(headOptions);
	const { pageSearchParams } = collectAppPageSearchParams(searchParams);
	const streamGeneratedHead = serveStreamingMetadata ?? shouldServeStreamingMetadata(pageRequest.request.headers.get("user-agent") ?? "", options.htmlLimitedBots);
	const metadataPlacement = hasDynamicMetadata && streamGeneratedHead && !placeStreamedMetadataInHead ? "body" : "head";
	const toClientError = (error) => isProduction ? sanitizeErrorForClient(error, "production") : error;
	const resolveHead = cache(() => {
		const preparedHead = prepareAppPageHead(headOptions);
		const recoveredHead = recoverAppPageRouteHead(preparedHead, {
			applyFileBasedMetadata: options.applyFileBasedMetadata,
			basePath: options.basePath ?? "",
			metadataRoutes,
			resolvePlanOptions: () => createRouteNotFoundHeadPlanOptions({
				parallelBranches: headParallelRouteInputs,
				params: effectiveParams,
				primaryParallelBranch: primaryParallelRouteHeadInput,
				rootNotFoundModule,
				route
			}),
			routePath: route.pattern
		});
		onHeadPrepared?.({
			...recoveredHead,
			metadataPlacement
		});
		const outlet = preparedHead.routeErrors.then(null, (error) => {
			throw toClientError(error);
		});
		outlet.catch(() => null);
		const interceptOutlet = preparedHead.hiddenErrors.then(null, (error) => {
			throw toClientError(error);
		});
		interceptOutlet.catch(() => null);
		return {
			...recoveredHead,
			interceptOutlet,
			outlet
		};
	});
	const pageProps = { params: makeThenableParams(effectiveParams) };
	const pageTreePosition = (sourcePageSegments ?? route.routeSegments ?? []).length;
	const hasPageLoadingBoundary = resolveAppPageLoadingModuleAtOrAbove(route, pageTreePosition) !== null || isSiblingIntercept && resolveAppPageLoadingModuleAtOrAbove({
		loading: null,
		loadings: opts?.interceptLoadings,
		loadingTreePositions: opts?.interceptLoadingTreePositions
	}, pageTreePosition) !== null;
	const hasEmptyClientPageSearchParams = isForceStatic || isProduction && process.env.__NEXT_CONFIG_OUTPUT === "export";
	const pageRenderDependency = EffectivePageComponent && !isReactOwnedAppComponent(EffectivePageComponent) ? createAppPageRenderDependency() : null;
	const createPageElement = (PageComponent, props, renderDependency, tagError) => {
		if (searchParams && isAppClientReference(PageComponent)) {
			const { searchParams: _slotSearchParams, ...pageProps } = props;
			return createElement(ClientPageRoot, {
				Component: PageComponent,
				pageProps,
				...hasEmptyClientPageSearchParams ? { emptySearchParams: true } : {}
			});
		}
		if (isReactOwnedAppComponent(PageComponent)) {
			const invocationProps = { ...props };
			if (searchParams) invocationProps.searchParams = observePageSearchParamsAccess ? makeObservedAppPageSearchParamsThenable(pageSearchParams) : makeThenableParams(pageSearchParams);
			return createElement(PageComponent, withUseCachePageMarker(PageComponent, invocationProps));
		}
		return createElement(createPageInvoker(PageComponent, props, renderDependency, tagError));
	};
	const createPageInvoker = (PageComponent, props, renderDependency, tagError) => {
		const PageInvoker = () => {
			const invocationProps = { ...props };
			if (searchParams) invocationProps.searchParams = observePageSearchParamsAccess ? makeObservedAppPageSearchParamsThenable(pageSearchParams) : makeThenableParams(pageSearchParams);
			try {
				const result = invokeAppComponent(PageComponent, withUseCachePageMarker(PageComponent, invocationProps), tagError);
				if (isPromiseLike(result)) {
					if (renderDependency) Promise.resolve().then(() => renderDependency.release());
					return Promise.resolve(result).then((resolvedResult) => renderDependency ? renderAfterAppDependencies(resolvedResult, renderDependency.resultDependencies) : resolvedResult, tagError === void 0 ? void 0 : (error) => {
						throw tagError(error);
					});
				}
				renderDependency?.release();
				return renderDependency ? renderAfterAppDependencies(result, renderDependency.resultDependencies) : result;
			} catch (error) {
				if (isAppRenderSuspension(error)) {
					if (renderDependency && hasPageLoadingBoundary) Promise.resolve().then(() => renderDependency.release());
					throw error;
				}
				renderDependency?.release();
				throw tagError === void 0 ? error : tagError(error);
			}
		};
		return PageInvoker;
	};
	const pageSearchParamsThenable = searchParams ? makeThenableParams(pageSearchParams) : void 0;
	const mountedSlotIds = mountedSlotsHeader ? new Set(mountedSlotsHeader.split(" ")) : null;
	const slotOverrides = buildSlotOverrides(route, params, routePath, opts, hiddenParallelRoutes || outletParallelRouteIndex !== null ? (() => {
		const outlet = createElement(AppPageInterceptMetadataOutlet, { resolveHead });
		return streamGeneratedHead ? createElement(Suspense, { fallback: null }, outlet) : outlet;
	})() : null);
	const createSiblingInterceptElement = (metadataOutlet) => {
		if (!isSiblingIntercept || !EffectivePageComponent) return null;
		const pageSlot = pageRenderDependency && opts?.interceptLayouts?.some((layoutModule) => layoutModule?.default) ? createSiblingInterceptPageSlot(createPageInvoker(EffectivePageComponent, pageProps, pageRenderDependency), pageRenderDependency.release) : null;
		let element = createElement(Fragment, null, pageSlot ? createElement(pageSlot.Outlet) : createPageElement(EffectivePageComponent, pageProps, pageRenderDependency), metadataOutlet);
		const layoutIndexesByTreePosition = /* @__PURE__ */ new Map();
		for (const [index, layoutModule] of (opts?.interceptLayouts ?? []).entries()) {
			if (!layoutModule) continue;
			const treePosition = opts?.interceptLayoutSegments?.[index]?.length ?? 0;
			const indexes = layoutIndexesByTreePosition.get(treePosition) ?? [];
			indexes.push(index);
			layoutIndexesByTreePosition.set(treePosition, indexes);
		}
		const loadingIndexesByTreePosition = /* @__PURE__ */ new Map();
		for (const [index, loadingModule] of (opts?.interceptLoadings ?? []).entries()) {
			if (!loadingModule?.default) continue;
			const treePosition = opts?.interceptLoadingTreePositions?.[index];
			if (treePosition !== void 0) loadingIndexesByTreePosition.set(treePosition, index);
		}
		const notFoundsByTreePosition = /* @__PURE__ */ new Map();
		for (const [index, notFoundModule] of (opts?.interceptNotFounds ?? []).entries()) {
			const treePosition = opts?.interceptNotFoundTreePositions?.[index];
			if (notFoundModule?.default && treePosition !== void 0) notFoundsByTreePosition.set(treePosition, notFoundModule.default);
		}
		const accessBoundaries = [...(opts?.interceptForbiddens ?? []).map((module, index) => [
			module,
			opts?.interceptForbiddenTreePositions?.[index],
			ForbiddenBoundary
		]), ...(opts?.interceptUnauthorizeds ?? []).map((module, index) => [
			module,
			opts?.interceptUnauthorizedTreePositions?.[index],
			UnauthorizedBoundary
		])];
		const accessBoundaryTreePositions = accessBoundaries.flatMap(([module, treePosition]) => module?.default && treePosition != null ? [treePosition] : []);
		const errorsByTreePosition = /* @__PURE__ */ new Map();
		for (const [index, errorModule] of (opts?.interceptErrors ?? []).entries()) {
			const treePosition = opts?.interceptErrorTreePositions?.[index];
			if (errorModule?.default && treePosition !== void 0) errorsByTreePosition.set(treePosition, errorModule.default);
		}
		const treePositions = Array.from(/* @__PURE__ */ new Set([
			...layoutIndexesByTreePosition.keys(),
			...loadingIndexesByTreePosition.keys(),
			...accessBoundaryTreePositions,
			...notFoundsByTreePosition.keys(),
			...errorsByTreePosition.keys()
		])).sort((left, right) => left - right);
		for (let index = treePositions.length - 1; index >= 0; index--) {
			const treePosition = treePositions[index];
			const loadingIndex = loadingIndexesByTreePosition.get(treePosition);
			const LoadingComponent = loadingIndex === void 0 ? null : opts?.interceptLoadings?.[loadingIndex]?.default;
			if (LoadingComponent) element = createElement(Suspense, { fallback: createElement(LoadingComponent) }, element);
			const NotFoundComponent = notFoundsByTreePosition.get(treePosition);
			if (NotFoundComponent) element = createElement(NotFoundBoundary, {
				fallback: createElement(NotFoundComponent),
				children: element
			});
			for (const [module, boundaryTreePosition, AccessBoundary] of accessBoundaries) {
				const FallbackComponent = module?.default;
				if (!FallbackComponent || boundaryTreePosition !== treePosition) continue;
				element = createElement(AccessBoundary, {
					fallback: createElement(FallbackComponent),
					children: element
				});
			}
			const ErrorComponent = errorsByTreePosition.get(treePosition);
			if (ErrorComponent) element = createElement(ErrorBoundary, {
				fallback: ErrorComponent,
				children: element
			});
			const layoutIndexes = layoutIndexesByTreePosition.get(treePosition) ?? [];
			for (let layoutOffset = layoutIndexes.length - 1; layoutOffset >= 0; layoutOffset--) {
				const layoutIndex = layoutIndexes[layoutOffset];
				const layoutModule = opts?.interceptLayouts?.[layoutIndex];
				if (!layoutModule) continue;
				const interceptLayoutSegments = opts?.interceptLayoutSegments?.[layoutIndex] ?? [];
				const LayoutComponent = traceGetLayoutOrPageModule(resolveInterceptLayoutTraceSegment(opts?.interceptBranchSegments, interceptLayoutSegments), () => layoutModule.default);
				if (!LayoutComponent) continue;
				const interceptLayoutParams = resolveInterceptLayoutParams(opts?.interceptBranchSegments ?? interceptLayoutSegments, interceptLayoutSegments, effectiveParams);
				element = createElement(LayoutComponent, withUseCacheLayoutMarker(LayoutComponent, { params: makeThenableParams(interceptLayoutParams) }), element);
			}
		}
		return pageSlot ? createElement(Fragment, null, createElement(pageSlot.Starter), element) : element;
	};
	return traceCreateComponentTree(() => {
		if (effectivePageModule) traceGetLayoutOrPageModule(APP_PAGE_SEGMENT_KEY, () => effectivePageModule);
		return buildAppPageElements({
			element: !isSiblingIntercept && EffectivePageComponent ? createPageElement(EffectivePageComponent, pageProps, pageRenderDependency, tagAppPagePageError) : null,
			renderElementWithMetadataOutlet: isSiblingIntercept && EffectivePageComponent ? createSiblingInterceptElement : null,
			createPageElement(component, props, slotLayoutIndex, slotNotFoundBoundary) {
				return createPageElement(component, props, null, slotLayoutIndex === void 0 ? void 0 : (error) => tagAppPageSlotError(error, slotLayoutIndex, slotNotFoundBoundary));
			},
			globalErrorModule: globalErrorModule ?? DEFAULT_GLOBAL_ERROR_MODULE,
			isRscRequest,
			isUncacheableRender,
			routeTreeOnlyPrefetchShell,
			interceptionId: opts?.interceptionId ?? null,
			mountedLayouts,
			mountedSlotIds,
			makeThenableParams,
			matchedParams: params,
			pageRenderDependency,
			metadataPlacement,
			resolveHead,
			resolvedMetadataPathname: routePath,
			scriptNonce: options.scriptNonce,
			streamingMetadataOutletSuspended: streamGeneratedHead,
			renderIdentity,
			routePath,
			semanticPageIdentity,
			semanticInterceptionTargetRouteId: opts?.interceptTargetRouteGraphId ?? null,
			siblingInterceptSegmentKeys: isSiblingIntercept ? resolveSiblingInterceptSegmentKeys(sourcePageSegments, route.routeSegments, opts, params, effectiveParams) : null,
			sourcePageSegments,
			rootNotFoundModule: rootNotFoundModule ?? null,
			rootForbiddenModule: rootForbiddenModule ?? null,
			rootUnauthorizedModule: rootUnauthorizedModule ?? null,
			route,
			searchParams: pageSearchParamsThenable,
			slotOverrides,
			renderMode,
			trailingSlash: options.trailingSlash
		});
	});
}
/**
* Build the per-request `slotOverrides` map. Combines:
*  - Interception overrides (existing behavior — swap in the intercepting page
*    and its layouts when the request is intercepted into this slot).
*  - Slot-specific param extraction for inherited slots whose URL pattern
*    has different param names than the route's. The runtime matches the
*    cleaned request path against `slot.slotPatternParts` to produce
*    slot-scoped params, which `app-page-route-wiring` then hands to the
*    slot page instead of the route's matched params.
*
* `routePath` is the already-normalized request pathname (basePath stripped).
* Re-parsing `request.url` here would re-introduce the basePath and silently
* break the match for any app that configures one.
*/
function buildSlotOverrides(route, routeParams, routePath, opts, interceptMetadataOutlet) {
	const overrides = {};
	if (opts && opts.interceptSlotKey && opts.interceptPage && opts.interceptSlotKey !== "__vinext_page_intercept") overrides[opts.interceptSlotKey] = {
		branchSegments: opts.interceptBranchSegments ?? null,
		identitySegments: resolveInterceptedSlotIdentitySegments(opts.interceptSourcePageSegments, opts.interceptSlotKey),
		forbiddenModules: opts.interceptForbiddens ?? null,
		forbiddenTreePositions: opts.interceptForbiddenTreePositions ?? null,
		layoutModules: opts.interceptLayouts || null,
		layoutSegments: opts.interceptLayoutSegments ?? null,
		loadingModules: opts.interceptLoadings || null,
		loadingTreePositions: opts.interceptLoadingTreePositions ?? null,
		metadataOutlet: interceptMetadataOutlet ?? null,
		notFoundModules: opts.interceptNotFounds ?? null,
		notFoundTreePositions: opts.interceptNotFoundTreePositions ?? null,
		pageModule: opts.interceptPage,
		params: opts.interceptParams || routeParams,
		routeSegments: resolveInterceptedSlotSegments(opts.interceptSourcePageSegments, opts.interceptSlotKey),
		unauthorizedModules: opts.interceptUnauthorizeds ?? null,
		unauthorizedTreePositions: opts.interceptUnauthorizedTreePositions ?? null,
		errorModules: opts.interceptErrors ?? null,
		errorTreePositions: opts.interceptErrorTreePositions ?? null
	};
	const slotParamOverrides = resolveSlotParamOverrides(route, routePath);
	for (const [slotKey, params] of Object.entries(slotParamOverrides ?? {})) {
		const existing = overrides[slotKey];
		overrides[slotKey] = existing ? {
			...existing,
			params: existing.params ?? params
		} : { params };
	}
	return Object.keys(overrides).length > 0 ? overrides : null;
}
/**
* The state key of each segment a sibling intercept's levels retain, from the
* app root down to the segment its element renders, so its Activity lists key
* like Next.js's for the intercepting route: the marker segment carries its
* marker, and a dynamic marker segment keys per value. The intercepting
* route's own layouts and boundaries render inside its page element, so the
* levels stop above the first of them.
*/
function resolveSiblingInterceptSegmentKeys(sourcePageSegments, routeSegments, opts, routeParams, interceptParams) {
	if (!sourcePageSegments || !routeSegments) return null;
	const markerIndex = sourcePageSegments.findIndex((segment) => APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS.some(({ prefix }) => segment.startsWith(prefix)));
	if (markerIndex < 0) return null;
	if (routeSegments.length !== markerIndex || routeSegments.some((segment, index) => segment !== sourcePageSegments[index])) return null;
	const branchTreePositions = [
		...(opts?.interceptLayouts ?? []).flatMap((layoutModule, index) => layoutModule?.default ? [opts?.interceptLayoutSegments?.[index]?.length ?? 0] : []),
		...opts?.interceptLoadingTreePositions ?? [],
		...opts?.interceptNotFoundTreePositions ?? [],
		...opts?.interceptForbiddenTreePositions ?? [],
		...opts?.interceptUnauthorizedTreePositions ?? [],
		...opts?.interceptErrorTreePositions ?? []
	];
	const segmentCount = Math.max(markerIndex, Math.min(sourcePageSegments.length, markerIndex + Math.min(...branchTreePositions) - 1));
	return sourcePageSegments.slice(0, segmentCount).map((segment, index) => {
		const marker = index === markerIndex ? APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS.find(({ prefix }) => segment.startsWith(prefix)) : void 0;
		return resolveAppPageSemanticSegmentStateKey({
			marker: marker?.prefix ?? null,
			paramSource: "route",
			segment: marker ? segment.slice(marker.prefix.length) : segment
		}, index < markerIndex ? routeParams : interceptParams);
	});
}
const APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS = [
	{
		prefix: "(...)",
		levels: Number.POSITIVE_INFINITY
	},
	{
		prefix: "(..)(..)",
		levels: 2
	},
	{
		prefix: "(..)",
		levels: 1
	},
	{
		prefix: "(.)",
		levels: 0
	}
];
function resolveInterceptedSlotSource(sourcePageSegments, slotKey) {
	if (!sourcePageSegments) return null;
	const slotPathSeparator = slotKey.indexOf("@");
	const ownerSegments = (slotPathSeparator >= 0 ? slotKey.slice(slotPathSeparator + 1) : "").split("/").filter(Boolean);
	let segmentStart = ownerSegments.length;
	if (segmentStart === 0 || !ownerSegments.every((segment, index) => sourcePageSegments[index] === segment)) {
		let slotName = null;
		for (let index = ownerSegments.length - 1; index >= 0; index--) if (ownerSegments[index].startsWith("@")) {
			slotName = ownerSegments[index];
			break;
		}
		let slotIndex = -1;
		if (slotName) for (let index = sourcePageSegments.length - 1; index >= 0; index--) {
			const hasOwnedMarker = sourcePageSegments.slice(index + 1).some((segment) => APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS.some(({ prefix }) => segment.startsWith(prefix)));
			if (sourcePageSegments[index] === slotName && hasOwnedMarker) {
				slotIndex = index;
				break;
			}
		}
		if (slotIndex < 0) return null;
		segmentStart = slotIndex + 1;
	}
	const markerOffset = sourcePageSegments.slice(segmentStart).findIndex((segment) => APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS.some(({ prefix }) => segment.startsWith(prefix)));
	if (markerOffset < 0) return null;
	const markerIndex = segmentStart + markerOffset;
	const markerSegment = sourcePageSegments[markerIndex];
	const marker = APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS.find(({ prefix }) => markerSegment.startsWith(prefix));
	return marker ? {
		marker,
		markerIndex,
		segmentStart
	} : null;
}
function isInterceptedSlotIdentitySegment(segment) {
	return !segment.startsWith("@");
}
function isVisibleInterceptedSlotSegment(segment) {
	return isInterceptedSlotIdentitySegment(segment) && !isAppPageRouteGroupSegment(segment);
}
/**
* Resolve the slot's semantic branch: the segments that give the intercepted
* slot its identity, with the interception marker split off and each segment
* already bound to the param map that owns it (the route's params up to the
* marker, the slot's params from the marker on).
*/
function resolveInterceptedSlotIdentitySegments(sourcePageSegments, slotKey) {
	const source = resolveInterceptedSlotSource(sourcePageSegments, slotKey);
	if (!source || !sourcePageSegments) return null;
	const semanticSegments = [];
	let beforeMarker = true;
	for (let index = source.segmentStart; index < sourcePageSegments.length; index++) {
		const segment = sourcePageSegments[index];
		if (!isInterceptedSlotIdentitySegment(segment)) continue;
		const isMarkerSegment = index === source.markerIndex;
		semanticSegments.push({
			marker: isMarkerSegment ? source.marker.prefix : null,
			paramSource: beforeMarker && !isMarkerSegment ? "route" : "slot",
			segment: isMarkerSegment ? segment.slice(source.marker.prefix.length) : segment
		});
		if (isMarkerSegment) beforeMarker = false;
	}
	return semanticSegments;
}
function resolveInterceptedSlotSegments(sourcePageSegments, slotKey) {
	const source = resolveInterceptedSlotSource(sourcePageSegments, slotKey);
	if (!source || !sourcePageSegments) return null;
	const { marker, markerIndex, segmentStart } = source;
	const routeSegments = sourcePageSegments.slice(segmentStart, markerIndex).filter(isVisibleInterceptedSlotSegment);
	const markerSegment = sourcePageSegments[markerIndex];
	if (Number.isFinite(marker.levels)) routeSegments.splice(Math.max(0, routeSegments.length - marker.levels), marker.levels);
	else routeSegments.length = 0;
	const targetSegment = markerSegment.slice(marker.prefix.length);
	if (targetSegment) routeSegments.push(targetSegment);
	routeSegments.push(...sourcePageSegments.slice(markerIndex + 1).filter(isVisibleInterceptedSlotSegment));
	return routeSegments;
}
//#endregion
export { APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS, buildPageElements, resolveInterceptedSlotIdentitySegments, resolveInterceptedSlotSegments, resolveSiblingInterceptSegmentKeys };
