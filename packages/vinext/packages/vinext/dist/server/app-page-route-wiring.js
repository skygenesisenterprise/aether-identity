import { APP_RSC_RENDER_MODE_PREFETCH_EMPTY, APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL } from "./app-rsc-render-mode.js";
import { fnv1a64 } from "../utils/hash.js";
import { createInlineScriptTag, escapeHtmlAttr } from "./html.js";
import { APP_LAYOUT_IDS_KEY, APP_ROOT_LAYOUT_KEY, APP_SKIPPED_LAYOUT_IDS_KEY, APP_STATIC_SIBLINGS_KEY, AppElementsWire, normalizeAppElementsSlotBindings } from "./app-elements-wire.js";
import { APP_PREFETCH_LOADING_SHELL_MARKER_KEY, APP_STREAMING_METADATA_BODY_ID_PREFIX } from "./app-elements.js";
import { createBfcacheChildSegmentStateKey } from "./bfcache-identity.js";
import { AppRouterScrollTarget } from "../shims/app-router-scroll.js";
import { withUseCacheLayoutMarker } from "../shims/internal/app-page-props-cache-key.js";
import { BfcacheChildrenBoundary, BfcacheSegmentBoundary, Children as Children$1, ParallelSlot, Slot } from "../shims/slot.js";
import DefaultForbidden from "../shims/default-forbidden.js";
import DefaultGlobalError from "../shims/default-global-error.js";
import DefaultNotFound from "../shims/default-not-found.js";
import DefaultUnauthorized from "../shims/default-unauthorized.js";
import { ErrorBoundary, ForbiddenBoundary, GlobalErrorBoundary, HttpAccessFallbackPassthrough, NotFoundBoundary, RedirectBoundary, UnauthorizedBoundary } from "../shims/error-boundary.js";
import { LayoutSegmentProvider } from "../shims/layout-segment-context.js";
import { MetadataHead, ViewportHead, renderMetadataToHtml } from "../shims/metadata.js";
import { StreamedIconsInsertion } from "../shims/streamed-icons.js";
import { hashMountedLayoutIdentity } from "./app-mounted-layouts.js";
import { APP_PAGE_SEGMENT_KEY, isAppPageRouteGroupSegment, resolveAppPageChildSegments, resolveAppPageSegmentStateKey, resolveAppPageTemplateStateKey } from "./app-page-segment-state.js";
import { APP_PAGE_NOT_FOUND_BOUNDARY_ID, tagAppPageLayoutError, tagAppPageSlotError } from "./app-page-execution.js";
import { resolveAppPageBranchParams, resolveAppPageSegmentParams } from "./app-page-params.js";
import { createAppRenderDependency, invokeAppComponentMappingErrors, isReactOwnedAppComponent, renderAfterAppDependencies, renderAppComponentWithDependencyBarrier } from "./app-render-dependency.js";
import { createAppPageLayoutGate, registerAppPageLayoutGate } from "./app-page-layout-gate.js";
import { probeReactServerSubtree } from "./app-page-probe.js";
import { createAppPageSegmentPlan } from "./app-page-segment-plan.js";
import { resolveAppPageModuleTraceSegment, traceGetLayoutOrPageModule } from "./app-page-tracing.js";
import { Fragment, Suspense } from "react";
import { Fragment as Fragment$1, jsx, jsxs } from "react/jsx-runtime";
//#region src/server/app-page-route-wiring.tsx
const APP_PAGE_SLOT_SEGMENT_KEY = "(__SLOT__)";
const APP_PAGE_LAYOUT_PROBE_CHILD = /* @__PURE__ */ jsx(Fragment, {});
const DEFAULT_GLOBAL_ERROR_COMPONENT = DefaultGlobalError;
const DEFAULT_NOT_FOUND_COMPONENT = DefaultNotFound;
const DEFAULT_FORBIDDEN_COMPONENT = DefaultForbidden;
const DEFAULT_UNAUTHORIZED_COMPONENT = DefaultUnauthorized;
function resolveSlotLayoutParams(routeSegments, treePosition, params) {
	return resolveAppPageBranchParams(routeSegments, treePosition, params);
}
/**
* A parallel slot's layout, whose notFound(), forbidden() and unauthorized()
* are caught above the layout that renders the slot, as its page's are. Next.js
* attaches the slot's own boundaries inside that layout, so they never catch it.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx
*/
function createSlotLayoutElement(LayoutComponent, props, slotLayoutIndex, notFoundBoundary) {
	if (slotLayoutIndex === void 0 || isReactOwnedAppComponent(LayoutComponent)) return /* @__PURE__ */ jsx(LayoutComponent, { ...props });
	const SlotLayoutInvoker = () => invokeAppComponentMappingErrors(LayoutComponent, props, (error) => tagAppPageSlotError(error, slotLayoutIndex, notFoundBoundary));
	return /* @__PURE__ */ jsx(SlotLayoutInvoker, {});
}
/**
* A route layout, whose notFound(), forbidden() and unauthorized() are caught
* above it: its own boundaries wrap only its `children`. The layout's index
* tags what it throws, so the response's fallback finds that boundary from the
* render. `onSettled` hears how the layout rendered.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx
*/
function createRouteLayoutElement(LayoutComponent, props, layoutIndex, dependency, onSettled) {
	const mapError = (error) => tagAppPageLayoutError(error, layoutIndex);
	if (dependency) return renderAppComponentWithDependencyBarrier(LayoutComponent, props, dependency, mapError, onSettled);
	if (isReactOwnedAppComponent(LayoutComponent)) return /* @__PURE__ */ jsx(LayoutComponent, { ...props });
	const RouteLayoutInvoker = () => invokeAppComponentMappingErrors(LayoutComponent, props, mapError, onSettled);
	RouteLayoutInvoker.displayName = LayoutComponent.displayName ?? LayoutComponent.name;
	return /* @__PURE__ */ jsx(RouteLayoutInvoker, {});
}
function getDefaultExport(module) {
	return module?.default ?? null;
}
function getErrorBoundaryExport(module) {
	return module?.default ?? null;
}
function createAppPageTreePath(routeSegments, treePosition) {
	const treePathSegments = routeSegments?.slice(0, treePosition) ?? [];
	if (treePathSegments.length === 0) return "/";
	return `/${treePathSegments.join("/")}`;
}
/**
* Renders the layout at `layoutIndex` with a placeholder for its children, so
* whatever it or a component it renders throws comes out.
*/
function probeAppPageLayout(options) {
	const treePosition = options.route.layoutTreePositions?.[options.layoutIndex] ?? 0;
	const LayoutComponent = getDefaultExport(options.route.layouts[options.layoutIndex]);
	if (!LayoutComponent) return null;
	const layoutParams = resolveAppPageSegmentParams(options.route.routeSegments, treePosition, options.matchedParams);
	return probeReactServerSubtree(/* @__PURE__ */ jsx(LayoutComponent, {
		...withUseCacheLayoutMarker(LayoutComponent, { params: options.makeThenableParams(layoutParams) }),
		children: APP_PAGE_LAYOUT_PROBE_CHILD
	}));
}
function createAppPageLayoutEntries(route) {
	return route.layouts.map((layoutModule, index) => {
		const treePosition = route.layoutTreePositions?.[index] ?? 0;
		const treePath = createAppPageTreePath(route.routeSegments, treePosition);
		return {
			errorModule: route.errorTreePositions ? null : route.errors?.[index] ?? null,
			forbiddenModule: route.forbiddens?.[index] ?? null,
			id: AppElementsWire.encodeLayoutId(treePath),
			layoutModule,
			notFoundModule: route.notFounds?.[index] ?? null,
			unauthorizedModule: route.unauthorizeds?.[index] ?? null,
			treePath,
			treePosition
		};
	});
}
function createAppPageTemplateEntries(route) {
	return (route.templates ?? []).map((templateModule, index) => {
		const treePosition = route.templateTreePositions?.[index] ?? 0;
		const treePath = createAppPageTreePath(route.routeSegments, treePosition);
		return {
			id: AppElementsWire.encodeTemplateId(treePath),
			templateModule,
			treePath,
			treePosition
		};
	});
}
function createAppPageSourcePage(routeSegments) {
	return `/${[...routeSegments ?? [], "page"].join("/")}`;
}
function resolveAppPageLayoutSegmentProviderSegments(routeSegments, treePosition, params) {
	const segments = resolveAppPageChildSegments(routeSegments, treePosition, params);
	return segments.at(-1) === "__PAGE__" ? segments.slice(0, -1) : segments;
}
function createAppPageErrorEntries(route) {
	return (route.errorPaths ?? route.errors ?? []).flatMap((errorModule, index) => {
		if (!errorModule) return [];
		const treePosition = route.errorTreePositions?.[index];
		if (treePosition === void 0) return [];
		return [{
			errorModule,
			treePosition
		}];
	});
}
function createAppPageLoadingEntries(route) {
	return (route.loadings ?? []).flatMap((loadingModule, index) => {
		if (!loadingModule) return [];
		const treePosition = route.loadingTreePositions?.[index];
		if (treePosition === void 0) return [];
		return [{
			loadingModule,
			treePosition
		}];
	});
}
function resolveAppPageLoadingModuleAtOrAbove(route, treePosition) {
	let nearest = null;
	for (const entry of createAppPageLoadingEntries(route)) if (entry.treePosition <= treePosition && getDefaultExport(entry.loadingModule) !== null && (nearest === null || entry.treePosition > nearest.treePosition)) nearest = entry;
	if (nearest?.loadingModule) return nearest.loadingModule;
	return getDefaultExport(route.loading) === null ? null : route.loading ?? null;
}
function getPrefetchLoadingEntry(route) {
	let rootEntry = null;
	let firstNestedEntry = null;
	for (const [index, loadingModule] of (route.loadings ?? []).entries()) {
		if (!getDefaultExport(loadingModule)) continue;
		const treePosition = route.loadingTreePositions?.[index];
		if (treePosition === void 0) continue;
		if (treePosition === 0) rootEntry ??= {
			loadingModule,
			treePosition
		};
		else if (firstNestedEntry === null || treePosition < firstNestedEntry.treePosition) firstNestedEntry = {
			loadingModule,
			treePosition
		};
	}
	if (firstNestedEntry) return firstNestedEntry;
	if (rootEntry) return rootEntry;
	return getDefaultExport(route.loading) ? {
		loadingModule: route.loading,
		treePosition: route.routeSegments?.length ?? 0
	} : null;
}
function createAppPageSlotLoadingEntries(slot, override) {
	const entries = [];
	const slotLoadingModules = (slot.loadings?.length ?? 0) > 0 ? slot.loadings : slot.loading ? [slot.loading] : [];
	const slotLoadingTreePositions = (slot.loadingTreePositions?.length ?? 0) > 0 ? slot.loadingTreePositions : [0];
	for (const [index, loadingModule] of slotLoadingModules.entries()) {
		const treePosition = slotLoadingTreePositions[index];
		if (!getDefaultExport(loadingModule) || treePosition === void 0) continue;
		if (override && treePosition !== 0) continue;
		entries.push({
			loadingModule,
			treePosition
		});
	}
	for (const [index, loadingModule] of (override?.loadingModules ?? []).entries()) {
		const treePosition = override?.loadingTreePositions?.[index];
		if (!getDefaultExport(loadingModule) || treePosition === void 0) continue;
		entries.push({
			loadingModule,
			treePosition
		});
	}
	return entries;
}
/**
* Only an override that replaces the slot's page or layouts changes its tree.
* A params-only override, as built for an inherited slot with its own param
* names, keeps the slot's nested loading boundaries.
*/
function getAppPageSlotTreeOverride(override) {
	return override?.pageModule != null || override?.layoutModules !== void 0 ? override ?? null : null;
}
function getFirstLoadingEntry(entries) {
	return entries.reduce((first, entry) => first === null || entry.treePosition < first.treePosition ? entry : first, null);
}
function createAppPageParallelSlotEntries(layoutIndex, layoutEntries, route, getEffectiveSlotParams, resolveSlotOverride) {
	const parallelSlots = {};
	for (const [slotKey, slot] of Object.entries(route.slots ?? {})) {
		const slotName = slot.name;
		const targetIndex = slot.layoutIndex >= 0 ? slot.layoutIndex : layoutEntries.length - 1;
		if (targetIndex !== layoutIndex) continue;
		const slotId = resolveAppPageSlotId(slot, layoutEntries[targetIndex]?.treePath ?? "/");
		const slotParams = getEffectiveSlotParams(slotKey, slotName);
		const routeSegments = resolveSlotOverride(slotKey, slotName)?.routeSegments ?? slot.routeSegments;
		const slotSegments = routeSegments ? resolveAppPageLayoutSegmentProviderSegments(routeSegments, 0, slotParams) : [];
		parallelSlots[slotName] = /* @__PURE__ */ jsx(LayoutSegmentProvider, {
			providerId: slotId,
			segmentMap: { children: slotSegments },
			children: /* @__PURE__ */ jsx(Slot, { id: slotId })
		});
	}
	return Object.keys(parallelSlots).length > 0 ? parallelSlots : void 0;
}
function resolveAppPageSlotId(slot, treePath) {
	return AppElementsWire.encodeSlotId(slot.name, treePath);
}
function resolveAppPageChildrenSlotId(childrenSlot) {
	return AppElementsWire.encodeSlotId("children", childrenSlot.ownerTreePath);
}
function resolveAppPageSlotBindingState(slot, override) {
	if (getDefaultExport(override?.pageModule) ?? getDefaultExport(slot.page)) return "active";
	if (getDefaultExport(slot.default)) return "default";
	return "unmatched";
}
function createAppPageSlotBindings(route, layoutEntries, resolveSlotOverride, options) {
	const bindings = [];
	if (route.childrenSlot) {
		const ownerLayoutId = layoutEntries.find((layoutEntry) => layoutEntry.treePath === route.childrenSlot?.ownerTreePath)?.id;
		const slotId = resolveAppPageChildrenSlotId(route.childrenSlot);
		bindings.push({
			...route.childrenSlot.state === "active" ? { activeRouteId: options.routeId } : {},
			ownerLayoutId: ownerLayoutId ?? null,
			slotId,
			state: route.childrenSlot.state
		});
	}
	for (const [slotKey, slot] of Object.entries(route.slots ?? {})) {
		const layoutEntry = layoutEntries[slot.layoutIndex >= 0 ? slot.layoutIndex : layoutEntries.length - 1] ?? null;
		const ownerLayoutId = layoutEntry?.id ?? null;
		const override = resolveSlotOverride(slotKey, slot.name);
		const slotId = resolveAppPageSlotId(slot, layoutEntry?.treePath ?? "/");
		const state = resolveAppPageSlotBindingState(slot, override);
		const activeRouteId = state === "active" ? options.interception?.slotId === slotId ? options.interception.targetRouteId : AppElementsWire.encodeRouteId(options.routePath, null) : null;
		const isInterceptedSlot = options.interception?.slotId === slotId;
		bindings.push({
			...activeRouteId !== null ? { activeRouteId } : {},
			...isInterceptedSlot && options.interceptionId !== null ? { interceptionId: options.interceptionId } : {},
			...isInterceptedSlot ? { interceptionSourceMatchedUrl: options.interception.sourceMatchedUrl } : {},
			ownerLayoutId,
			slotId,
			state
		});
	}
	return normalizeAppElementsSlotBindings(bindings, { layoutIds: layoutEntries.map((entry) => entry.id) });
}
function createAppPageRouteHead(resolveHead, pathname, metadataPlacement, trailingSlash) {
	return /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("meta", { charSet: "utf-8" }), resolveHead ? /* @__PURE__ */ jsx(AppPageHead, {
		metadataPlacement,
		pathname,
		resolveHead,
		trailingSlash
	}) : /* @__PURE__ */ jsx(ViewportHead, { viewport: {} })] });
}
async function AppPageHead(props) {
	const head = props.resolveHead();
	const [metadata, viewport] = await Promise.all([props.metadataPlacement === "head" ? head.metadata : null, head.viewport]);
	return /* @__PURE__ */ jsxs(Fragment$1, { children: [metadata ? /* @__PURE__ */ jsx(MetadataHead, {
		metadata,
		pathname: props.pathname,
		trailingSlash: props.trailingSlash
	}) : null, viewport ? /* @__PURE__ */ jsx(ViewportHead, { viewport }) : null] });
}
AppPageHead.displayName = "Vinext.Head";
function hasStreamedIcons(metadata) {
	const icons = metadata.icons;
	if (!icons) return false;
	if (typeof icons === "string" || icons instanceof URL || Array.isArray(icons)) return !Array.isArray(icons) || icons.length > 0;
	if ("url" in icons) return true;
	return Boolean(icons.shortcut || icons.icon || icons.apple || icons.other);
}
function createStreamedIconKey(pathname, metadataHtml) {
	return `vi${fnv1a64(`${pathname}\0${metadataHtml}`)}`;
}
const STREAMED_ICON_KEY_PLACEHOLDER = "vinext-pending-streamed-icon-key";
const REINSERT_STREAMED_ICONS_SCRIPT = `document.querySelectorAll('body link[rel="icon"], body link[rel="apple-touch-icon"]').forEach(el => document.head.appendChild(el));const a='data-vinext-streamed-icon',o=el=>{const m=el.getAttribute(a),i=m.lastIndexOf(':');return Number(m.slice(i+1))};[...document.querySelectorAll('link['+a+']')].sort((l,r)=>o(l)-o(r)).forEach(el=>document.head.appendChild(el))`;
function createAppPageRouteBodyMetadata(metadata, pathname, metadataPlacement, trailingSlash, scriptNonce) {
	if (!metadata || metadataPlacement !== "body") return null;
	const streamedIconKey = hasStreamedIcons(metadata) ? STREAMED_ICON_KEY_PLACEHOLDER : void 0;
	const renderedMetadataHtml = renderMetadataToHtml(metadata, pathname, {
		trailingSlash,
		streamedIconKey
	});
	const metadataKey = streamedIconKey ? createStreamedIconKey(pathname, renderedMetadataHtml) : "";
	const parserInsertedMetadataHtml = (streamedIconKey ? renderedMetadataHtml.replaceAll(`<link data-vinext-streamed-icon="${STREAMED_ICON_KEY_PLACEHOLDER}:`, () => `<link data-vinext-streamed-icon="${escapeHtmlAttr(metadataKey)}:`) : renderedMetadataHtml) + createInlineScriptTag(REINSERT_STREAMED_ICONS_SCRIPT, scriptNonce);
	return /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("div", {
		hidden: true,
		suppressHydrationWarning: true,
		dangerouslySetInnerHTML: { __html: parserInsertedMetadataHtml }
	}), /* @__PURE__ */ jsx(StreamedIconsInsertion, { metadataKey })] });
}
async function AppPageStreamingMetadata(props) {
	try {
		return createAppPageRouteBodyMetadata(await props.resolveHead().metadata, props.pathname, "body", props.trailingSlash, props.scriptNonce);
	} catch {
		return null;
	}
}
AppPageStreamingMetadata.displayName = "Vinext.StreamingMetadata";
async function AppPageMetadataOutlet(props) {
	return props.resolveHead().outlet;
}
AppPageMetadataOutlet.displayName = "Vinext.MetadataOutlet";
function createAppPageStreamingMetadataOutlet(elementId, suspended = true) {
	if (!elementId) return null;
	const outlet = /* @__PURE__ */ jsx(Slot, { id: elementId });
	return suspended ? /* @__PURE__ */ jsx(Suspense, {
		fallback: null,
		children: outlet
	}) : outlet;
}
function createAppPageStreamingMetadataBody(elementId) {
	if (!elementId) return null;
	return /* @__PURE__ */ jsx("div", {
		hidden: true,
		children: /* @__PURE__ */ jsx(Suspense, {
			fallback: null,
			children: /* @__PURE__ */ jsx(Slot, { id: elementId })
		})
	});
}
function buildAppPageElements(options) {
	const renderIdentity = options.renderIdentity;
	const interceptionContext = renderIdentity?.interceptionContext ?? options.interceptionContext ?? null;
	const renderMode = options.renderMode ?? "navigation";
	const routeSegments = options.route.routeSegments ?? [];
	const routeId = renderIdentity?.routeId ?? AppElementsWire.encodeRouteId(options.routePath, interceptionContext);
	const pageId = renderIdentity?.pageId ?? AppElementsWire.encodePageId(options.routePath, interceptionContext);
	const pageElementId = options.route.childrenSlot ? resolveAppPageChildrenSlotId(options.route.childrenSlot) : pageId;
	const metadataPlacement = options.metadataPlacement ?? "head";
	const streamingMetadataOutletId = options.resolveHead ? `__vinext_streaming_metadata_outlet:${routeId}` : null;
	const layoutEntries = createAppPageLayoutEntries(options.route);
	const templateEntries = createAppPageTemplateEntries(options.route);
	const loadingEntries = createAppPageLoadingEntries(options.route);
	const errorEntries = createAppPageErrorEntries(options.route);
	const findNearestAncestorLoadingEntry = (treePosition) => {
		for (let index = loadingEntries.length - 1; index >= 0; index--) if (loadingEntries[index].treePosition < treePosition) return loadingEntries[index];
	};
	const findNearestLoadingEntryAtOrAbove = (treePosition) => {
		let nearest;
		for (const entry of loadingEntries) if (entry.treePosition <= treePosition && (!nearest || entry.treePosition > nearest.treePosition)) nearest = entry;
		return nearest;
	};
	const isPrefetchEmpty = renderMode === APP_RSC_RENDER_MODE_PREFETCH_EMPTY;
	const isPrefetchLoadingShell = renderMode === APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL;
	const pageRenderDependency = isPrefetchLoadingShell ? null : options.pageRenderDependency;
	const prefetchLoadingEntry = isPrefetchLoadingShell ? getPrefetchLoadingEntry(options.route) : null;
	const layoutEntriesByTreePosition = /* @__PURE__ */ new Map();
	const templateEntriesByTreePosition = /* @__PURE__ */ new Map();
	const loadingEntriesByTreePosition = /* @__PURE__ */ new Map();
	const errorEntriesByTreePosition = /* @__PURE__ */ new Map();
	for (const layoutEntry of layoutEntries) layoutEntriesByTreePosition.set(layoutEntry.treePosition, layoutEntry);
	for (const templateEntry of templateEntries) templateEntriesByTreePosition.set(templateEntry.treePosition, templateEntry);
	for (const loadingEntry of loadingEntries) loadingEntriesByTreePosition.set(loadingEntry.treePosition, loadingEntry);
	for (const errorEntry of errorEntries) errorEntriesByTreePosition.set(errorEntry.treePosition, errorEntry);
	const isOutermostEntryBelowLoading = (loadingTreePosition, treePosition, kind) => {
		const enclosesEntry = (entryTreePosition, sameSegmentEncloses) => entryTreePosition > loadingTreePosition && (entryTreePosition < treePosition || sameSegmentEncloses && entryTreePosition === treePosition);
		return !layoutEntries.some((entry) => getDefaultExport(entry.layoutModule) && enclosesEntry(entry.treePosition, kind !== "layout")) && !templateEntries.some((entry) => getDefaultExport(entry.templateModule) && enclosesEntry(entry.treePosition, kind === "page"));
	};
	const layoutIndicesByTreePosition = /* @__PURE__ */ new Map();
	for (let index = 0; index < layoutEntries.length; index++) layoutIndicesByTreePosition.set(layoutEntries[index].treePosition, index);
	const resolveAccessBoundaries = (segmentModules, segmentTreePositions, getLayoutModule, builtInComponent) => {
		const files = /* @__PURE__ */ new Map();
		if (segmentTreePositions) for (const [index, treePosition] of segmentTreePositions.entries()) {
			const module = segmentModules?.[index];
			if (module && getDefaultExport(module)) files.set(treePosition, module);
		}
		else for (const entry of layoutEntries) {
			const module = getLayoutModule(entry);
			if (module && getDefaultExport(module)) files.set(entry.treePosition, module);
		}
		const boundaries = /* @__PURE__ */ new Map();
		for (const [treePosition, module] of files) {
			const component = getDefaultExport(module);
			if (component) boundaries.set(treePosition, {
				component,
				module
			});
		}
		const rootTreePosition = layoutEntriesByTreePosition.has(0) ? 0 : layoutEntries[0]?.treePosition ?? null;
		let rootModuleTreePosition = files.has(0) ? 0 : null;
		for (const treePosition of files.keys()) if (rootTreePosition !== null && treePosition <= rootTreePosition && (rootModuleTreePosition === null || treePosition > rootModuleTreePosition)) rootModuleTreePosition = treePosition;
		const rootModule = rootModuleTreePosition === null ? void 0 : files.get(rootModuleTreePosition);
		const rootComponent = getDefaultExport(rootModule) ?? builtInComponent;
		if (rootComponent) {
			const rootBoundary = {
				component: rootComponent,
				module: rootModule ?? null
			};
			if (rootTreePosition !== null && !files.has(rootTreePosition)) boundaries.set(rootTreePosition, rootBoundary);
			const firstSegment = routeSegments[0];
			if (firstSegment !== void 0 && isAppPageRouteGroupSegment(firstSegment) && !files.has(1)) boundaries.set(1, rootBoundary);
		}
		for (const treePosition of boundaries.keys()) {
			const hasLayout = layoutEntriesByTreePosition.has(treePosition);
			if (rootTreePosition !== null && treePosition < rootTreePosition || !hasLayout && (treePosition === 0 || treePosition >= routeSegments.length)) boundaries.delete(treePosition);
		}
		return boundaries;
	};
	const rootNotFoundModule = options.route.segmentNotFoundTreePositions ? null : options.rootNotFoundModule;
	const rootForbiddenModule = options.route.segmentForbiddenTreePositions ? null : options.rootForbiddenModule;
	const rootUnauthorizedModule = options.route.segmentUnauthorizedTreePositions ? null : options.rootUnauthorizedModule;
	const notFoundBoundaries = resolveAccessBoundaries(options.route.segmentNotFounds, options.route.segmentNotFoundTreePositions, (entry) => entry.notFoundModule, rootNotFoundModule ? null : DEFAULT_NOT_FOUND_COMPONENT);
	const forbiddenBoundaries = resolveAccessBoundaries(options.route.segmentForbiddens, options.route.segmentForbiddenTreePositions, (entry) => entry.forbiddenModule, rootForbiddenModule ? null : DEFAULT_FORBIDDEN_COMPONENT);
	const unauthorizedBoundaries = resolveAccessBoundaries(options.route.segmentUnauthorizeds, options.route.segmentUnauthorizedTreePositions, (entry) => entry.unauthorizedModule, rootUnauthorizedModule ? null : DEFAULT_UNAUTHORIZED_COMPONENT);
	const layoutGate = createAppPageLayoutGate();
	const layoutDependenciesByIndex = /* @__PURE__ */ new Map();
	const layoutDependenciesBefore = [];
	const slotDependenciesByLayoutIndex = [];
	const templateDependenciesById = /* @__PURE__ */ new Map();
	const templateDependenciesBeforeById = /* @__PURE__ */ new Map();
	const pageDependencies = [];
	const rootLayoutTreePath = layoutEntries[0]?.treePath ?? null;
	const slotNameCounts = /* @__PURE__ */ new Map();
	for (const slot of Object.values(options.route.slots ?? {})) {
		const slotName = slot.name;
		slotNameCounts.set(slotName, (slotNameCounts.get(slotName) ?? 0) + 1);
	}
	const orderedTreePositions = Array.from(/* @__PURE__ */ new Set([
		...layoutEntries.map((entry) => entry.treePosition),
		...templateEntries.map((entry) => entry.treePosition),
		...loadingEntries.map((entry) => entry.treePosition),
		...errorEntries.map((entry) => entry.treePosition),
		...notFoundBoundaries.keys(),
		...forbiddenBoundaries.keys(),
		...unauthorizedBoundaries.keys()
	])).sort((left, right) => left - right);
	const resolveSlotOverride = (slotKey, slotName) => {
		const overrideByKey = options.slotOverrides?.[slotKey];
		if (overrideByKey) return overrideByKey;
		if (slotKey === slotName || (slotNameCounts.get(slotName) ?? 0) === 1) return options.slotOverrides?.[slotName];
	};
	const interception = renderIdentity?.interception ?? options.interception ?? null;
	const slotBindings = createAppPageSlotBindings(options.route, layoutEntries, resolveSlotOverride, {
		interception,
		interceptionId: options.interceptionId ?? null,
		routeId,
		routePath: options.routePath
	});
	const prefetchSlotLoadingEntries = isPrefetchLoadingShell ? Object.entries(options.route.slots ?? {}).flatMap(([slotKey, slot]) => {
		return getFirstLoadingEntry(createAppPageSlotLoadingEntries(slot, getAppPageSlotTreeOverride(resolveSlotOverride(slotKey, slot.name)))) ? [{ ownerTreePosition: slot.ownerTreePosition ?? 0 }] : [];
	}) : [];
	const prefetchLoadingComponent = getDefaultExport(prefetchLoadingEntry?.loadingModule);
	const shouldRenderPrefetchLoadingShell = isPrefetchLoadingShell && (prefetchLoadingComponent !== null || prefetchSlotLoadingEntries.length > 0);
	const streamingMetadataBodyId = options.resolveHead && metadataPlacement === "body" && (!isPrefetchLoadingShell || shouldRenderPrefetchLoadingShell) ? `${APP_STREAMING_METADATA_BODY_ID_PREFIX}${routeId}` : null;
	const prefetchCutoffTreePosition = isPrefetchLoadingShell ? prefetchLoadingEntry?.treePosition ?? prefetchSlotLoadingEntries.reduce((deepest, entry) => Math.max(deepest, entry.ownerTreePosition), 0) : null;
	const includesPrefetchTreePosition = (treePosition) => prefetchCutoffTreePosition === null || treePosition <= prefetchCutoffTreePosition;
	const segmentPlan = createAppPageSegmentPlan({
		includeSlot(ownerTreePosition, targetTreePosition) {
			if (isPrefetchEmpty) return false;
			if (!isPrefetchLoadingShell) return true;
			return prefetchLoadingEntry ? ownerTreePosition <= prefetchLoadingEntry.treePosition : includesPrefetchTreePosition(targetTreePosition);
		},
		interception,
		layoutEntries,
		matchedParams: options.matchedParams,
		pageElementId,
		resolveSlotOverride,
		rootLayoutTreePath,
		route: options.route,
		routeSegments,
		semanticPageIdentity: options.semanticPageIdentity,
		semanticInterceptionTargetRouteId: options.semanticInterceptionTargetRouteId ?? null,
		slotBindings,
		templateEntries
	});
	const routeResetKey = segmentPlan.routeResetKey;
	const skippedLayoutIds = /* @__PURE__ */ new Set();
	if (options.mountedLayouts && options.isRscRequest === true && options.isUncacheableRender === true && renderMode === "navigation" && interception === null) for (const layoutEntry of layoutEntries) {
		const identity = segmentPlan.bfcacheSegmentIdentities[layoutEntry.id];
		if (identity === void 0) break;
		if (!options.mountedLayouts.has(hashMountedLayoutIdentity(identity))) break;
		skippedLayoutIds.add(layoutEntry.id);
	}
	const slotPlansByKey = new Map(segmentPlan.slots.map((slot) => [slot.key, slot]));
	const resolveRouteSegmentResetKey = (treePosition) => resolveAppPageSegmentStateKey(routeSegments, treePosition, options.matchedParams);
	const metadataEntries = AppElementsWire.createMetadataEntries({
		bfcacheSegmentIdentities: segmentPlan.bfcacheSegmentIdentities,
		interception,
		interceptionContext,
		layoutIds: layoutEntries.map((entry) => entry.id),
		rootLayoutTreePath,
		routeId,
		sourcePage: createAppPageSourcePage(options.sourcePageSegments ?? routeSegments),
		slotBindings
	});
	if (isPrefetchEmpty) return {
		...metadataEntries,
		[APP_LAYOUT_IDS_KEY]: [],
		[APP_ROOT_LAYOUT_KEY]: null,
		[pageElementId]: null,
		[routeId]: null
	};
	if (isPrefetchLoadingShell && !shouldRenderPrefetchLoadingShell && options.routeTreeOnlyPrefetchShell === true) return {
		...metadataEntries,
		...options.route.staticSiblings && options.route.staticSiblings.length > 0 ? { [APP_STATIC_SIBLINGS_KEY]: options.route.staticSiblings } : {},
		[pageElementId]: null,
		[routeId]: null
	};
	const elements = {};
	for (const slotPlan of segmentPlan.slots) for (const segment of slotPlan.nestedBfcacheSegments) elements[segment.id] = null;
	if (options.route.staticSiblings && options.route.staticSiblings.length > 0) elements[APP_STATIC_SIBLINGS_KEY] = options.route.staticSiblings;
	if (options.resolveHead && streamingMetadataBodyId) elements[streamingMetadataBodyId] = /* @__PURE__ */ jsx(AppPageStreamingMetadata, {
		pathname: options.resolvedMetadataPathname ?? options.routePath,
		resolveHead: options.resolveHead,
		scriptNonce: options.scriptNonce,
		trailingSlash: options.trailingSlash
	});
	if (options.resolveHead && streamingMetadataOutletId) elements[streamingMetadataOutletId] = /* @__PURE__ */ jsx(AppPageMetadataOutlet, { resolveHead: options.resolveHead });
	const getEffectiveSlotParams = (slotKey, _slotName) => slotPlansByKey.get(slotKey)?.params ?? options.matchedParams;
	for (const treePosition of orderedTreePositions) {
		if (isPrefetchLoadingShell && !includesPrefetchTreePosition(treePosition)) continue;
		const layoutIndex = layoutIndicesByTreePosition.get(treePosition);
		if (layoutIndex !== void 0) {
			const layoutEntry = layoutEntries[layoutIndex];
			layoutDependenciesBefore[layoutIndex] = [...pageDependencies];
			if (!skippedLayoutIds.has(layoutEntry.id) && getDefaultExport(layoutEntry.layoutModule)) {
				const layoutDependency = createAppRenderDependency();
				layoutDependenciesByIndex.set(layoutIndex, layoutDependency);
				pageDependencies.push(layoutDependency);
			}
			slotDependenciesByLayoutIndex[layoutIndex] = [...pageDependencies];
		}
		const templateEntry = templateEntriesByTreePosition.get(treePosition);
		if (!templateEntry || !getDefaultExport(templateEntry.templateModule)) continue;
		const templateDependency = createAppRenderDependency();
		templateDependenciesById.set(templateEntry.id, templateDependency);
		templateDependenciesBeforeById.set(templateEntry.id, [...pageDependencies]);
		pageDependencies.push(templateDependency);
	}
	pageRenderDependency?.setResultDependencies(pageDependencies);
	const routeLoadingComponent = getDefaultExport(options.route.loading);
	if (shouldRenderPrefetchLoadingShell) elements[APP_PREFETCH_LOADING_SHELL_MARKER_KEY] = "LoadingBoundary";
	const pageLoadingModule = resolveAppPageLoadingModuleAtOrAbove(options.route, routeSegments.length);
	const pageLoadingEntry = loadingEntries.find((entry) => entry.loadingModule === pageLoadingModule);
	const PageLoadingComponent = pageRenderDependency && (!pageLoadingEntry || isOutermostEntryBelowLoading(pageLoadingEntry.treePosition, routeSegments.length, "page")) ? getDefaultExport(pageLoadingModule) : null;
	const streamingMetadataOutlet = createAppPageStreamingMetadataOutlet(streamingMetadataOutletId, options.streamingMetadataOutletSuspended);
	const renderElementWithMetadataOutlet = options.renderElementWithMetadataOutlet;
	const pageContent = renderElementWithMetadataOutlet ? renderElementWithMetadataOutlet(streamingMetadataOutlet) : options.element;
	const pageElement = PageLoadingComponent ? /* @__PURE__ */ jsx(Suspense, {
		fallback: /* @__PURE__ */ jsx(PageLoadingComponent, {}),
		children: pageContent
	}, routeResetKey) : pageContent;
	elements[pageElementId] = isPrefetchLoadingShell ? null : pageRenderDependency ? pageElement : renderAfterAppDependencies(pageElement, pageDependencies);
	for (const templateEntry of templateEntries) {
		if (isPrefetchLoadingShell && !includesPrefetchTreePosition(templateEntry.treePosition)) continue;
		const templateComponent = getDefaultExport(templateEntry.templateModule);
		if (!templateComponent) continue;
		const TemplateComponent = templateComponent;
		const templateDependency = templateDependenciesById.get(templateEntry.id);
		let templateElement = templateDependency ? renderAppComponentWithDependencyBarrier(TemplateComponent, { children: /* @__PURE__ */ jsx(Children$1, {}) }, templateDependency) : /* @__PURE__ */ jsx(TemplateComponent, { children: /* @__PURE__ */ jsx(Children$1, {}) });
		const ancestorLoadingEntry = findNearestAncestorLoadingEntry(templateEntry.treePosition);
		const ancestorLoadingComponent = getDefaultExport(ancestorLoadingEntry?.loadingModule);
		if (ancestorLoadingComponent && ancestorLoadingEntry && isOutermostEntryBelowLoading(ancestorLoadingEntry.treePosition, templateEntry.treePosition, "template")) {
			const AncestorLoadingComponent = ancestorLoadingComponent;
			const loadingResetKey = resolveRouteSegmentResetKey(ancestorLoadingEntry.treePosition);
			templateElement = /* @__PURE__ */ jsx(Suspense, {
				fallback: /* @__PURE__ */ jsx(AncestorLoadingComponent, {}),
				children: templateElement
			}, loadingResetKey || routeResetKey);
		}
		elements[templateEntry.id] = renderAfterAppDependencies(templateElement, [...pageRenderDependency ? [pageRenderDependency] : [], ...templateDependenciesBeforeById.get(templateEntry.id) ?? []]);
	}
	for (let index = 0; index < layoutEntries.length; index++) {
		const layoutEntry = layoutEntries[index];
		if (isPrefetchLoadingShell && !includesPrefetchTreePosition(layoutEntry.treePosition)) continue;
		if (skippedLayoutIds.has(layoutEntry.id)) continue;
		if (!layoutEntry.layoutModule) continue;
		const layoutComponent = traceGetLayoutOrPageModule(resolveAppPageModuleTraceSegment(routeSegments, layoutEntry.treePosition), () => getDefaultExport(layoutEntry.layoutModule));
		if (!layoutComponent) continue;
		const layoutParams = resolveAppPageSegmentParams(options.route.routeSegments, layoutEntry.treePosition, options.matchedParams);
		const layoutProps = { params: options.makeThenableParams(layoutParams) };
		for (const slot of Object.values(options.route.slots ?? {})) {
			const slotName = slot.name;
			if ((slot.layoutIndex >= 0 ? slot.layoutIndex : layoutEntries.length - 1) !== index) continue;
			layoutProps[slotName] = /* @__PURE__ */ jsx(ParallelSlot, { name: slotName });
		}
		const LayoutComponent = layoutComponent;
		const ancestorLoadingEntry = findNearestAncestorLoadingEntry(layoutEntry.treePosition);
		const holdsResponse = !ancestorLoadingEntry && !isReactOwnedAppComponent(LayoutComponent);
		if (holdsResponse) layoutGate.hold(layoutEntry.id, index);
		let layoutElement = createRouteLayoutElement(LayoutComponent, withUseCacheLayoutMarker(LayoutComponent, {
			...layoutProps,
			children: /* @__PURE__ */ jsx(Children$1, {})
		}), index, layoutDependenciesByIndex.get(index), holdsResponse ? (failure) => layoutGate.settle(layoutEntry.id, failure) : void 0);
		layoutElement = /* @__PURE__ */ jsx(RedirectBoundary, {
			resetKey: resolveRouteSegmentResetKey(layoutEntry.treePosition),
			children: layoutElement
		});
		const ancestorLoadingComponent = getDefaultExport(ancestorLoadingEntry?.loadingModule);
		if (ancestorLoadingComponent && ancestorLoadingEntry && isOutermostEntryBelowLoading(ancestorLoadingEntry.treePosition, layoutEntry.treePosition, "layout")) {
			const AncestorLoadingComponent = ancestorLoadingComponent;
			const loadingResetKey = resolveRouteSegmentResetKey(ancestorLoadingEntry.treePosition);
			layoutElement = /* @__PURE__ */ jsx(Suspense, {
				fallback: /* @__PURE__ */ jsx(AncestorLoadingComponent, {}),
				children: layoutElement
			}, loadingResetKey || routeResetKey);
		}
		elements[layoutEntry.id] = renderAfterAppDependencies(layoutElement, [...pageRenderDependency ? [pageRenderDependency] : [], ...layoutDependenciesBefore[index] ?? []]);
	}
	for (const slotPlan of segmentPlan.slots) {
		const { branchSegments, includedInPayload, nestedBfcacheSegments, ownerTreePosition, params: slotParams, resetKey: slotResetKey, routeSegments: slotRouteSegments, slot, slotId, slotOverride, targetIndex } = slotPlan;
		const isOwnedAtRoutePrefetchCutoff = isPrefetchLoadingShell && prefetchLoadingEntry !== null && ownerTreePosition === prefetchLoadingEntry.treePosition;
		if (!includedInPayload) continue;
		const slotOwnerParams = resolveAppPageSegmentParams(options.route.routeSegments, layoutEntries[targetIndex]?.treePosition ?? 0, options.matchedParams);
		const slotTreeOverride = getAppPageSlotTreeOverride(slotOverride);
		const hasSlotTreeOverride = slotTreeOverride !== null;
		const slotLoadingEntries = createAppPageSlotLoadingEntries(slot, slotTreeOverride);
		const prefetchSlotLoadingEntry = isOwnedAtRoutePrefetchCutoff ? prefetchLoadingEntry : isPrefetchLoadingShell ? getFirstLoadingEntry(slotLoadingEntries) : null;
		if (isPrefetchLoadingShell && prefetchSlotLoadingEntry === null) continue;
		const resolvedOverrideOrPageComponent = slotOverride?.pageModule || slot.page ? traceGetLayoutOrPageModule(APP_PAGE_SEGMENT_KEY, () => getDefaultExport(slotOverride?.pageModule) ?? getDefaultExport(slot.page)) : null;
		const resolvedDefaultComponent = getDefaultExport(slot.default);
		if (!resolvedOverrideOrPageComponent && resolvedDefaultComponent && options.isRscRequest && options.mountedSlotIds?.has(slotId)) continue;
		const slotComponent = resolvedOverrideOrPageComponent ?? resolvedDefaultComponent;
		const overrideOrPageComponent = resolvedOverrideOrPageComponent;
		if (!slotComponent && !isOwnedAtRoutePrefetchCutoff) {
			elements[slotId] = AppElementsWire.unmatchedSlotValue;
			continue;
		}
		const branchNotFounds = /* @__PURE__ */ new Map();
		const slotNotFoundModules = !overrideOrPageComponent ? void 0 : hasSlotTreeOverride ? slotOverride?.notFoundModules : slot.notFounds;
		const slotNotFoundTreePositions = hasSlotTreeOverride ? slotOverride?.notFoundTreePositions : slot.notFoundTreePositions;
		for (const [index, notFoundModule] of (slotNotFoundModules ?? []).entries()) {
			const component = getDefaultExport(notFoundModule);
			const treePosition = slotNotFoundTreePositions?.[index];
			if (component && treePosition !== void 0) branchNotFounds.set(treePosition, component);
		}
		const branchAccessBoundaries = /* @__PURE__ */ new Map();
		if (overrideOrPageComponent && hasSlotTreeOverride) for (const [modules, treePositions, Boundary] of [[
			slotOverride?.forbiddenModules,
			slotOverride?.forbiddenTreePositions,
			ForbiddenBoundary
		], [
			slotOverride?.unauthorizedModules,
			slotOverride?.unauthorizedTreePositions,
			UnauthorizedBoundary
		]]) for (const [index, module] of (modules ?? []).entries()) {
			const component = getDefaultExport(module);
			const treePosition = treePositions?.[index];
			if (!component || treePosition === void 0) continue;
			const entries = branchAccessBoundaries.get(treePosition) ?? [];
			entries.push({
				component,
				Boundary
			});
			branchAccessBoundaries.set(treePosition, entries);
		}
		const branchErrors = /* @__PURE__ */ new Map();
		const slotErrorModules = !overrideOrPageComponent ? void 0 : hasSlotTreeOverride ? slotOverride?.errorModules : slot.errors;
		const slotErrorTreePositions = hasSlotTreeOverride ? slotOverride?.errorTreePositions : slot.errorTreePositions;
		for (const [index, errorModule] of (slotErrorModules ?? []).entries()) {
			const component = getErrorBoundaryExport(errorModule);
			const treePosition = slotErrorTreePositions?.[index];
			if (component && treePosition !== void 0) branchErrors.set(treePosition, component);
		}
		const resolveSlotNotFoundBoundary = (treePosition) => {
			let caughtAt;
			for (const position of branchNotFounds.keys()) if (position < treePosition && (caughtAt === void 0 || position > caughtAt)) caughtAt = position;
			return caughtAt === void 0 ? void 0 : `${slotId}:${caughtAt}`;
		};
		let slotElement;
		if (prefetchSlotLoadingEntry) {
			const PrefetchSlotLoadingComponent = getDefaultExport(prefetchSlotLoadingEntry.loadingModule);
			slotElement = /* @__PURE__ */ jsx(PrefetchSlotLoadingComponent, {});
		} else {
			const slotProps = { params: options.makeThenableParams(slotParams) };
			if (options.searchParams !== void 0) slotProps.searchParams = options.searchParams;
			if (slotOverride?.props) Object.assign(slotProps, slotOverride.props);
			slotElement = options.createPageElement ? options.createPageElement(slotComponent, slotProps, targetIndex >= 0 ? targetIndex : void 0, resolveSlotNotFoundBoundary(Number.POSITIVE_INFINITY)) : (() => {
				return /* @__PURE__ */ jsx(slotComponent, { ...slotProps });
			})();
			if (overrideOrPageComponent) slotElement = /* @__PURE__ */ jsxs(Fragment, { children: [slotElement, slotOverride?.metadataOutlet] }, slotResetKey);
			slotElement = /* @__PURE__ */ jsx(RedirectBoundary, {
				resetKey: slotResetKey,
				children: slotElement
			});
		}
		const branchLayouts = /* @__PURE__ */ new Map();
		const addBranchLayout = (treePosition, entry) => {
			const entries = branchLayouts.get(treePosition) ?? [];
			entries.push(entry);
			branchLayouts.set(treePosition, entries);
		};
		if (hasSlotTreeOverride) for (const [layoutIndex, layoutModule] of (slotOverride?.layoutModules ?? []).entries()) {
			if (!layoutModule) continue;
			const treePosition = slotOverride?.layoutSegments?.[layoutIndex]?.length ?? branchSegments.length;
			const component = traceGetLayoutOrPageModule(resolveAppPageModuleTraceSegment(branchSegments, treePosition), () => getDefaultExport(layoutModule));
			if (!component) continue;
			addBranchLayout(treePosition, {
				component,
				params: resolveSlotLayoutParams(branchSegments, treePosition, slotParams)
			});
		}
		else for (const [layoutIndex, layoutModule] of (slot.configLayouts ?? []).entries()) {
			if (!layoutModule) continue;
			const treePosition = slot.configLayoutTreePositions?.[layoutIndex] ?? 0;
			const component = traceGetLayoutOrPageModule(resolveAppPageModuleTraceSegment(slotRouteSegments, treePosition), () => getDefaultExport(layoutModule));
			if (!component) continue;
			addBranchLayout(treePosition, {
				component,
				params: {
					...slotOwnerParams,
					...resolveSlotLayoutParams(slotRouteSegments, treePosition, slotParams)
				}
			});
		}
		const slotLayoutComponent = overrideOrPageComponent && slot.layout ? traceGetLayoutOrPageModule(APP_PAGE_SLOT_SEGMENT_KEY, () => getDefaultExport(slot.layout)) : null;
		if (slotLayoutComponent) {
			const rootEntries = branchLayouts.get(0) ?? [];
			branchLayouts.set(0, [{
				component: slotLayoutComponent,
				params: slotOwnerParams
			}, ...rootEntries]);
		}
		const branchLoadings = /* @__PURE__ */ new Map();
		for (const entry of slotLoadingEntries) {
			const component = getDefaultExport(entry.loadingModule);
			if (!component) continue;
			const components = branchLoadings.get(entry.treePosition) ?? [];
			components.push(component);
			branchLoadings.set(entry.treePosition, components);
		}
		const slotErrorComponent = getErrorBoundaryExport(slot.error);
		const branchTreePositions = Array.from(/* @__PURE__ */ new Set([
			...branchLayouts.keys(),
			...branchLoadings.keys(),
			...slotErrorComponent ? [0] : [],
			...branchNotFounds.keys(),
			...branchAccessBoundaries.keys(),
			...branchErrors.keys(),
			...nestedBfcacheSegments.flatMap((segment) => segment.treePosition === null ? [] : [segment.treePosition])
		])).filter((treePosition) => !prefetchSlotLoadingEntry || !isOwnedAtRoutePrefetchCutoff && treePosition <= prefetchSlotLoadingEntry.treePosition).sort((left, right) => left - right);
		for (let index = branchTreePositions.length - 1; index >= 0; index--) {
			const treePosition = branchTreePositions[index];
			const loadingComponents = prefetchSlotLoadingEntry ? [] : branchLoadings.get(treePosition) ?? [];
			for (let loadingIndex = loadingComponents.length - 1; loadingIndex >= 0; loadingIndex--) {
				const LoadingComponent = loadingComponents[loadingIndex];
				const loadingResetKey = resolveAppPageSegmentStateKey(branchSegments, treePosition, slotParams);
				slotElement = /* @__PURE__ */ jsx(Suspense, {
					fallback: /* @__PURE__ */ jsx(LoadingComponent, {}),
					children: slotElement
				}, loadingResetKey || slotResetKey);
			}
			const SlotNotFoundComponent = branchNotFounds.get(treePosition);
			if (SlotNotFoundComponent) slotElement = /* @__PURE__ */ jsx(NotFoundBoundary, {
				resetKey: resolveAppPageTemplateStateKey(branchSegments, treePosition, slotParams),
				fallback: /* @__PURE__ */ jsx(SlotNotFoundComponent, {}),
				caughtId: `${slotId}:${treePosition}`,
				children: slotElement
			});
			for (const { component: AccessComponent, Boundary } of branchAccessBoundaries.get(treePosition) ?? []) slotElement = /* @__PURE__ */ jsx(Boundary, {
				resetKey: resolveAppPageTemplateStateKey(branchSegments, treePosition, slotParams),
				fallback: /* @__PURE__ */ jsx(AccessComponent, {}),
				children: slotElement
			});
			const SegmentErrorComponent = branchErrors.get(treePosition) ?? (treePosition === 0 ? slotErrorComponent : null);
			if (SegmentErrorComponent) slotElement = /* @__PURE__ */ jsx(ErrorBoundary, {
				resetKey: treePosition === 0 ? slotResetKey : resolveAppPageSegmentStateKey(branchSegments, treePosition, slotParams) || slotResetKey,
				fallback: SegmentErrorComponent,
				children: slotElement
			});
			const nestedBfcacheSegment = nestedBfcacheSegments.find((segment) => segment.treePosition === treePosition);
			if (nestedBfcacheSegment) slotElement = /* @__PURE__ */ jsx(BfcacheSegmentBoundary, {
				id: nestedBfcacheSegment.id,
				stateKey: nestedBfcacheSegment.stateKey,
				children: slotElement
			});
			const layoutEntriesAtPosition = branchLayouts.get(treePosition) ?? [];
			for (let layoutIndex = layoutEntriesAtPosition.length - 1; layoutIndex >= 0; layoutIndex--) {
				const layoutEntry = layoutEntriesAtPosition[layoutIndex];
				slotElement = createSlotLayoutElement(layoutEntry.component, withUseCacheLayoutMarker(layoutEntry.component, {
					params: options.makeThenableParams(layoutEntry.params),
					children: slotElement
				}), targetIndex >= 0 ? targetIndex : void 0, prefetchSlotLoadingEntry ? void 0 : resolveSlotNotFoundBoundary(treePosition));
			}
		}
		const unalignedBfcacheSegment = nestedBfcacheSegments.find((segment) => segment.treePosition === null);
		if (unalignedBfcacheSegment) slotElement = /* @__PURE__ */ jsx(BfcacheSegmentBoundary, {
			id: unalignedBfcacheSegment.id,
			stateKey: unalignedBfcacheSegment.stateKey,
			children: slotElement
		});
		const ownerLoadingEntry = isPrefetchLoadingShell ? void 0 : findNearestLoadingEntryAtOrAbove(ownerTreePosition);
		const ownerLoadingComponent = getDefaultExport(ownerLoadingEntry?.loadingModule);
		const slotLayoutTreePosition = layoutEntries[targetIndex]?.treePosition;
		if (ownerLoadingComponent && ownerLoadingEntry && (slotLayoutTreePosition === void 0 || isOutermostEntryBelowLoading(ownerLoadingEntry.treePosition, slotLayoutTreePosition, "slot"))) {
			const OwnerLoadingComponent = ownerLoadingComponent;
			const ownerResetKey = resolveRouteSegmentResetKey(ownerLoadingEntry.treePosition);
			slotElement = /* @__PURE__ */ jsx(Suspense, {
				fallback: /* @__PURE__ */ jsx(OwnerLoadingComponent, {}),
				children: slotElement
			}, ownerResetKey || slotResetKey);
		}
		elements[slotId] = renderAfterAppDependencies(slotElement, [...pageRenderDependency ? [pageRenderDependency] : [], ...targetIndex >= 0 ? slotDependenciesByLayoutIndex[targetIndex] ?? [] : []]);
	}
	let routeChildren = /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx(LayoutSegmentProvider, {
		providerId: pageElementId,
		segmentMap: { children: [APP_PAGE_SEGMENT_KEY] },
		children: /* @__PURE__ */ jsx(Slot, { id: pageElementId })
	}), renderElementWithMetadataOutlet ? null : streamingMetadataOutlet] });
	if (isPrefetchLoadingShell) {
		if (prefetchLoadingComponent === null) routeChildren = null;
		else routeChildren = /* @__PURE__ */ jsx(prefetchLoadingComponent, {});
	} else {
		routeChildren = /* @__PURE__ */ jsx(RedirectBoundary, {
			resetKey: routeResetKey,
			children: routeChildren
		});
		if (routeLoadingComponent) routeChildren = /* @__PURE__ */ jsx(Suspense, {
			fallback: /* @__PURE__ */ jsx(routeLoadingComponent, {}),
			children: routeChildren
		}, routeResetKey);
		routeChildren = /* @__PURE__ */ jsx(AppRouterScrollTarget, { children: routeChildren });
	}
	const lastLayoutErrorModule = errorEntries.length > 0 ? errorEntries[errorEntries.length - 1].errorModule : null;
	const resolveAccessBoundaryOwner = (boundaries, pageModule) => {
		let deepest = null;
		for (const treePosition of boundaries.keys()) if (treePosition < routeSegments.length && (deepest === null || treePosition > deepest)) deepest = treePosition;
		return deepest !== null && boundaries.get(deepest)?.module === pageModule ? deepest : null;
	};
	const resolvePageAccessModule = (routeModule, rootModule) => (getDefaultExport(routeModule) ? routeModule : null) ?? (getDefaultExport(rootModule) ? rootModule : null) ?? null;
	const notFoundPageModule = resolvePageAccessModule(options.route.notFound, rootNotFoundModule);
	const forbiddenPageModule = resolvePageAccessModule(options.route.forbidden, rootForbiddenModule);
	const unauthorizedPageModule = resolvePageAccessModule(options.route.unauthorized, rootUnauthorizedModule);
	const notFoundOwnerTreePosition = resolveAccessBoundaryOwner(notFoundBoundaries, notFoundPageModule);
	const forbiddenOwnerTreePosition = resolveAccessBoundaryOwner(forbiddenBoundaries, forbiddenPageModule);
	const unauthorizedOwnerTreePosition = resolveAccessBoundaryOwner(unauthorizedBoundaries, unauthorizedPageModule);
	const notFoundComponent = getDefaultExport(notFoundPageModule) ?? (layoutEntries.length === 0 ? DEFAULT_NOT_FOUND_COMPONENT : null);
	const identifiesPageNotFoundCatcher = !renderElementWithMetadataOutlet;
	const isPageNotFoundCaughtAtPage = identifiesPageNotFoundCatcher && notFoundComponent !== null && notFoundOwnerTreePosition === null;
	let pageNotFoundCatcherTreePosition = null;
	if (identifiesPageNotFoundCatcher && !isPageNotFoundCaughtAtPage) {
		for (const treePosition of notFoundBoundaries.keys()) if (pageNotFoundCatcherTreePosition === null || treePosition > pageNotFoundCatcherTreePosition) pageNotFoundCatcherTreePosition = treePosition;
	}
	if (notFoundComponent) routeChildren = /* @__PURE__ */ jsx(NotFoundBoundary, {
		resetKey: routeResetKey,
		caughtId: isPageNotFoundCaughtAtPage ? APP_PAGE_NOT_FOUND_BOUNDARY_ID : void 0,
		fallback: notFoundOwnerTreePosition === null ? /* @__PURE__ */ jsx(notFoundComponent, {}) : /* @__PURE__ */ jsx(HttpAccessFallbackPassthrough, { status: 404 }),
		children: routeChildren
	});
	const forbiddenComponent = getDefaultExport(forbiddenPageModule);
	if (forbiddenComponent) routeChildren = /* @__PURE__ */ jsx(ForbiddenBoundary, {
		resetKey: routeResetKey,
		fallback: forbiddenOwnerTreePosition === null ? /* @__PURE__ */ jsx(forbiddenComponent, {}) : /* @__PURE__ */ jsx(HttpAccessFallbackPassthrough, { status: 403 }),
		children: routeChildren
	});
	const unauthorizedComponent = getDefaultExport(unauthorizedPageModule);
	if (unauthorizedComponent) routeChildren = /* @__PURE__ */ jsx(UnauthorizedBoundary, {
		resetKey: routeResetKey,
		fallback: unauthorizedOwnerTreePosition === null ? /* @__PURE__ */ jsx(unauthorizedComponent, {}) : /* @__PURE__ */ jsx(HttpAccessFallbackPassthrough, { status: 401 }),
		children: routeChildren
	});
	const pageErrorComponent = getErrorBoundaryExport(options.route.error);
	if (pageErrorComponent && options.route.error !== lastLayoutErrorModule) routeChildren = /* @__PURE__ */ jsx(ErrorBoundary, {
		resetKey: routeResetKey,
		fallback: pageErrorComponent,
		children: routeChildren
	});
	const firstLayoutWithElementTreePosition = layoutEntries.find((entry) => getDefaultExport(entry.layoutModule) !== null)?.treePosition;
	const siblingInterceptSegmentKeys = options.siblingInterceptSegmentKeys ?? null;
	const keepsSegmentLevelLists = String(process.env.__NEXT_CACHE_COMPONENTS) === "true" && firstLayoutWithElementTreePosition !== void 0 && !options.route.childrenSlot?.synthetic && (options.semanticPageIdentity === void 0 || siblingInterceptSegmentKeys !== null);
	const spineSegmentCount = siblingInterceptSegmentKeys?.length ?? routeSegments.length;
	const spineTreePositions = keepsSegmentLevelLists ? Array.from(/* @__PURE__ */ new Set([...orderedTreePositions, ...Array.from({ length: Math.max(0, spineSegmentCount - firstLayoutWithElementTreePosition) }, (_, offset) => firstLayoutWithElementTreePosition + 1 + offset)])).sort((left, right) => left - right) : orderedTreePositions;
	const renderedTreePositions = isPrefetchLoadingShell ? spineTreePositions.filter(includesPrefetchTreePosition) : spineTreePositions;
	const firstLayoutBelowShell = keepsSegmentLevelLists && isPrefetchLoadingShell ? layoutEntries.find((entry) => !includesPrefetchTreePosition(entry.treePosition) && getDefaultExport(entry.layoutModule) !== null) : void 0;
	let childSegmentElementId = firstLayoutBelowShell?.id ?? pageElementId;
	let childSegmentTreePosition = firstLayoutBelowShell?.treePosition ?? spineSegmentCount + 1;
	const retainChildSegment = (treePosition, children) => treePosition === childSegmentTreePosition - 1 ? /* @__PURE__ */ jsx(BfcacheChildrenBoundary, {
		id: childSegmentElementId,
		children
	}) : /* @__PURE__ */ jsx(BfcacheChildrenBoundary, {
		stateKey: createBfcacheChildSegmentStateKey(siblingInterceptSegmentKeys ? JSON.stringify(siblingInterceptSegmentKeys.slice(0, treePosition + 1)) : resolveAppPageTemplateStateKey(routeSegments, treePosition, options.matchedParams)),
		children
	});
	for (let index = renderedTreePositions.length - 1; index >= 0; index--) {
		const treePosition = renderedTreePositions[index];
		const segmentResetKey = resolveRouteSegmentResetKey(treePosition);
		let segmentChildren = routeChildren;
		const layoutEntry = layoutEntriesByTreePosition.get(treePosition);
		const templateEntry = templateEntriesByTreePosition.get(treePosition);
		const loadingEntry = loadingEntriesByTreePosition.get(treePosition);
		const errorEntry = errorEntriesByTreePosition.get(treePosition);
		if (!isPrefetchLoadingShell && treePosition < routeSegments.length) {
			const segmentLoadingComponent = getDefaultExport(loadingEntry?.loadingModule);
			if (segmentLoadingComponent) segmentChildren = /* @__PURE__ */ jsx(Suspense, {
				fallback: /* @__PURE__ */ jsx(segmentLoadingComponent, {}),
				children: segmentChildren
			}, segmentResetKey || routeResetKey);
		}
		const accessBoundaries = [
			[notFoundBoundaries, NotFoundBoundary],
			[forbiddenBoundaries, ForbiddenBoundary],
			[unauthorizedBoundaries, UnauthorizedBoundary]
		];
		const accessResetKey = resolveAppPageTemplateStateKey(routeSegments, treePosition, options.matchedParams);
		for (const [boundaries, AccessBoundary] of accessBoundaries) {
			const boundary = boundaries.get(treePosition);
			if (!boundary) continue;
			const BoundaryComponent = boundary.component;
			segmentChildren = AccessBoundary === NotFoundBoundary && treePosition === pageNotFoundCatcherTreePosition ? /* @__PURE__ */ jsx(NotFoundBoundary, {
				resetKey: accessResetKey,
				fallback: /* @__PURE__ */ jsx(BoundaryComponent, {}),
				caughtId: APP_PAGE_NOT_FOUND_BOUNDARY_ID,
				children: segmentChildren
			}) : /* @__PURE__ */ jsx(AccessBoundary, {
				resetKey: accessResetKey,
				fallback: /* @__PURE__ */ jsx(BoundaryComponent, {}),
				children: segmentChildren
			});
		}
		const segmentErrorComponent = getErrorBoundaryExport(errorEntry?.errorModule ?? layoutEntry?.errorModule);
		if (segmentErrorComponent) segmentChildren = /* @__PURE__ */ jsx(ErrorBoundary, {
			resetKey: segmentResetKey,
			fallback: segmentErrorComponent,
			children: segmentChildren
		});
		if (templateEntry && getDefaultExport(templateEntry.templateModule)) {
			const templateStateKey = resolveAppPageTemplateStateKey(routeSegments, templateEntry.treePosition, options.matchedParams);
			segmentChildren = /* @__PURE__ */ jsx(Slot, {
				id: templateEntry.id,
				children: segmentChildren
			}, String(process.env.__NEXT_CACHE_COMPONENTS) === "true" ? void 0 : templateStateKey);
		}
		const layoutHasElement = layoutEntry !== void 0 && getDefaultExport(layoutEntry.layoutModule) !== null;
		if (keepsSegmentLevelLists && !layoutHasElement && treePosition > firstLayoutWithElementTreePosition && treePosition < childSegmentTreePosition) segmentChildren = retainChildSegment(treePosition, segmentChildren);
		if (!layoutEntry) {
			routeChildren = segmentChildren;
			continue;
		}
		const layoutIndex = layoutIndicesByTreePosition.get(treePosition) ?? -1;
		const segmentMap = { children: resolveAppPageLayoutSegmentProviderSegments(options.route.childrenRouteSegments ?? routeSegments, layoutEntry.treePosition, options.matchedParams) };
		for (const [slotKey, slot] of Object.entries(options.route.slots ?? {})) {
			const slotName = slot.name;
			if ((slot.layoutIndex >= 0 ? slot.layoutIndex : layoutEntries.length - 1) !== layoutIndex) continue;
			const slotParams = getEffectiveSlotParams(slotKey, slotName);
			const slotOverride = resolveSlotOverride(slotKey, slotName);
			if (!(getDefaultExport(slotOverride?.pageModule) !== null || getDefaultExport(slot.page) !== null) && options.isRscRequest && options.mountedSlotIds?.has(resolveAppPageSlotId(slot, layoutEntry.treePath))) continue;
			const slotRouteSegments = slotOverride?.routeSegments ?? slot.routeSegments;
			segmentMap[slotName] = slotRouteSegments ? resolveAppPageLayoutSegmentProviderSegments(slotRouteSegments, 0, slotParams) : [];
		}
		routeChildren = /* @__PURE__ */ jsx(LayoutSegmentProvider, {
			providerId: layoutEntry.id,
			segmentMap,
			children: layoutHasElement ? /* @__PURE__ */ jsx(Slot, {
				id: layoutEntry.id,
				parallelSlots: createAppPageParallelSlotEntries(layoutIndex, layoutEntries, options.route, getEffectiveSlotParams, resolveSlotOverride),
				children: keepsSegmentLevelLists ? retainChildSegment(treePosition, segmentChildren) : /* @__PURE__ */ jsx(BfcacheChildrenBoundary, {
					id: childSegmentElementId,
					children: segmentChildren
				})
			}) : segmentChildren
		});
		if (layoutHasElement) {
			childSegmentElementId = layoutEntry.id;
			childSegmentTreePosition = treePosition;
		}
	}
	const globalErrorComponent = getErrorBoundaryExport(options.globalErrorModule);
	routeChildren = /* @__PURE__ */ jsx(GlobalErrorBoundary, {
		fallback: DEFAULT_GLOBAL_ERROR_COMPONENT,
		wrapsGlobalErrorBoundary: globalErrorComponent !== null,
		children: globalErrorComponent ? /* @__PURE__ */ jsx(ErrorBoundary, {
			fallback: globalErrorComponent,
			isGlobalErrorBoundary: true,
			children: routeChildren
		}) : routeChildren
	});
	const routeElement = /* @__PURE__ */ jsxs(Fragment$1, { children: [
		createAppPageRouteHead(options.resolveHead, options.resolvedMetadataPathname ?? options.routePath, metadataPlacement, options.trailingSlash),
		routeChildren,
		createAppPageStreamingMetadataBody(streamingMetadataBodyId)
	] });
	elements[routeId] = pageRenderDependency ? renderAfterAppDependencies(routeElement, [pageRenderDependency]) : routeElement;
	Object.assign(elements, metadataEntries, options.route.staticSiblings && options.route.staticSiblings.length > 0 ? { [APP_STATIC_SIBLINGS_KEY]: options.route.staticSiblings } : {}, shouldRenderPrefetchLoadingShell ? { [APP_PREFETCH_LOADING_SHELL_MARKER_KEY]: "LoadingBoundary" } : {}, skippedLayoutIds.size > 0 ? { [APP_SKIPPED_LAYOUT_IDS_KEY]: [...skippedLayoutIds] } : {});
	registerAppPageLayoutGate(elements, layoutGate);
	return elements;
}
//#endregion
export { buildAppPageElements, createAppPageLayoutEntries, createAppPageRouteBodyMetadata, createAppPageSourcePage, createAppPageTreePath, probeAppPageLayout, resolveAppPageChildSegments, resolveAppPageLoadingModuleAtOrAbove };
