import { compareFolderNames } from "../utils/compare.js";
import { runWithFetchDedupe } from "../shims/fetch-cache.js";
import { searchParamsToRecord } from "../utils/query.js";
import { mergeMetadataEntries, mergeParentMetadataEntries, mergeViewport, postProcessMetadata, resolveModuleMetadata as resolveModuleMetadata$1, resolveModuleViewport } from "../shims/metadata.js";
import { tagAppPageMetadataError } from "./app-page-execution.js";
import { createAppMetadataModuleRoute, traceGenerateMetadata } from "./app-metadata-tracing.js";
import { resolveAppPageBranchParams, resolveAppPageSegmentParams } from "./app-page-params.js";
//#region src/server/app-page-head.ts
/**
* Wrapped {@link _resolveModuleMetadata} that tags any thrown error with the
* `APP_PAGE_METADATA_ERROR_MARKER` symbol. The marker lets downstream special-
* error handling distinguish a `generateMetadata()` redirect/notFound from a
* page-component redirect/notFound, which matters because metadata is
* suspended/streamed in Next.js. Its redirects no longer become a plain
* HTTP 307: RSC navigation rides inside the flight payload (200), streaming
* document SSR gets an HTML refresh meta tag (200), and html-limited bots
* get a blocking 307 — whereas page redirects still emit a 307 for SSR.
* See https://github.com/cloudflare/vinext/issues/1347
* and Next.js test/e2e/app-dir/metadata-streaming.
*/
async function resolveModuleMetadata(moduleRoute, ...args) {
	try {
		return await (typeof args[0].generateMetadata === "function" ? traceGenerateMetadata(moduleRoute, () => resolveModuleMetadata$1(...args)) : resolveModuleMetadata$1(...args));
	} catch (error) {
		throw tagAppPageMetadataError(error);
	}
}
/** Whether each intercepting layout is in its intercepting page's own directory. */
function resolveInterceptLayoutsBesidePage(layoutSegments, branchSegments) {
	return (layoutSegments ?? []).map((segments) => segments.length === branchSegments?.length);
}
function resolveActiveParallelRouteHeadInputs(options) {
	const slotEntries = Object.entries(options.slots ?? {});
	return slotEntries.map(([slotKey, slot]) => {
		const ownerTreePosition = options.layoutTreePositions?.[slot.layoutIndex ?? 0] ?? 0;
		const ownerRouteSegments = options.routeSegments.slice(0, ownerTreePosition);
		const ownerParams = resolveAppPageSegmentParams(options.routeSegments, ownerTreePosition, options.params);
		const slotParams = options.slotParams?.[slotKey] ?? options.params;
		const notFoundParams = slot.notFound ? {
			...ownerParams,
			...resolveParallelLayoutParams(slot.routeSegments ?? options.routeSegments, slot.notFoundTreePosition ?? 0, slotParams)
		} : null;
		if (options.interceptSlotKey === slotKey && options.interceptPage) {
			const interceptLayouts = options.interceptLayouts ?? [];
			const inheritedSlotNotFound = slot.notFoundTreePosition === 0 ? slot.notFound ?? null : null;
			const interceptNotFound = options.interceptNotFound ?? inheritedSlotNotFound;
			const interceptRouteSegments = options.interceptSourcePageSegments ?? options.routeSegments;
			const interceptNotFoundRouteSegments = options.interceptNotFound ? (options.interceptNotFoundBranchSegments ?? interceptRouteSegments).slice(0, options.interceptNotFoundTreePosition ?? 0) : [...ownerRouteSegments, ...(slot.routeSegments ?? []).slice(0, slot.notFoundTreePosition ?? 0)];
			const interceptNotFoundParams = interceptNotFound ? {
				...ownerParams,
				...resolveParallelLayoutParams(options.interceptNotFoundBranchSegments ?? options.interceptBranchSegments ?? options.routeSegments, options.interceptNotFound ? options.interceptNotFoundTreePosition ?? 0 : slot.notFoundTreePosition ?? 0, options.interceptParams ?? options.params)
			} : null;
			return {
				head: {
					layoutModules: [slot.layout, ...interceptLayouts].filter(isPresent),
					layoutParams: [...slot.layout ? [ownerParams] : [], ...interceptLayouts.filter(isPresent).map((_, index) => {
						const segments = options.interceptLayoutSegments?.[index] ?? [];
						return {
							...ownerParams,
							...resolveParallelLayoutParams(options.interceptBranchSegments ?? segments, segments.length, options.interceptParams ?? options.params)
						};
					})],
					layoutsBesidePage: [...slot.layout ? [false] : [], ...resolveInterceptLayoutsBesidePage(options.interceptLayoutSegments, options.interceptBranchSegments)],
					layoutTreePositions: [...slot.layout ? [0] : [], ...interceptLayouts.filter(isPresent).map(() => options.routeSegments.length)],
					pageModule: options.interceptPage,
					params: options.interceptParams ?? options.params,
					routeSegments: interceptRouteSegments
				},
				...interceptNotFound ? {
					notFoundModule: interceptNotFound,
					notFoundModuleRouteSegments: interceptNotFoundRouteSegments,
					notFoundParams: interceptNotFoundParams
				} : {},
				ownerTreePosition,
				slotKey
			};
		}
		const slotRouteSegments = slot.routeSegments ?? options.routeSegments;
		const moduleRouteSegments = slot.routeSegments ?? [];
		const layoutTreePositions = [...slot.layout ? [0] : [], ...slot.configLayoutTreePositions ?? []];
		const pageTreePosition = slot.pageTreePosition;
		return {
			head: {
				layoutModules: [slot.layout, ...slot.configLayouts ?? []].filter(isPresent),
				layoutParams: [...slot.layout ? [ownerParams] : [], ...(slot.configLayoutTreePositions ?? []).map((treePosition) => ({
					...ownerParams,
					...resolveParallelLayoutParams(slot.routeSegments ?? options.routeSegments, treePosition, options.slotParams?.[slotKey] ?? options.params)
				}))],
				...pageTreePosition == null ? {} : { layoutsBesidePage: layoutTreePositions.map((treePosition) => treePosition >= pageTreePosition) },
				layoutTreePositions,
				pageModule: slot.page,
				params: slotParams,
				...ownerRouteSegments.length > 0 ? { moduleRoutePrefixSegments: ownerRouteSegments } : {},
				...slot.routeSegments ? {} : { moduleRouteSegments },
				routeSegments: slotRouteSegments
			},
			...slot.notFound && slot.page ? {
				notFoundModule: slot.notFound,
				notFoundModuleRouteSegments: [...ownerRouteSegments, ...moduleRouteSegments.slice(0, slot.notFoundTreePosition ?? 0)],
				notFoundParams
			} : {},
			ownerTreePosition,
			slotKey
		};
	}).map((input, index) => {
		const [slotKey, slot] = slotEntries[index];
		return {
			directoryDepth: slot.ownerTreePosition ?? input.ownerTreePosition,
			input,
			name: slot.name ?? slotKey
		};
	}).sort((left, right) => right.directoryDepth - left.directoryDepth || compareFolderNames(left.name, right.name)).map(({ input }) => input);
}
/**
* Whether a slot intercept keeps the source route's head. Next.js's client
* renders the head of the first leaf on a children-first walk of its router
* tree that skips `default` segments, and a slot intercept keeps the leaves
* before its slot from the source route. When one of them is a page, such as
* the source page in `children`, the source head stays; otherwise the walk
* reaches the intercept's leaf, headed by the intercepting render.
* `sourceParallelRoutes` are the source route's own slot branches, in the
* walk's order (resolveActiveParallelRouteHeadInputs).
* https://github.com/vercel/next.js/blob/canary/packages/next/src/client/components/router-reducer/reducers/find-head-in-cache.ts
*/
function slotInterceptKeepsSourceHead(options) {
	const { route } = options;
	if (route.page != null && (route.childrenSlot?.state ?? "active") === "active") return true;
	const interceptIndex = options.sourceParallelRoutes.findIndex((input) => input.slotKey === options.interceptSlotKey);
	return options.sourceParallelRoutes.slice(0, interceptIndex === -1 ? void 0 : interceptIndex).some((input) => input.head.pageModule != null);
}
/**
* Like Promise.all, but awaits the already-started promises one at a time, so
* the first rejection in this order wins, not the first to settle. Next.js's
* accumulateMetadata and accumulateViewport await their loader-tree items this
* way, so an earlier segment's signal beats a later one's. Each promise is
* handled up front, so none rejects unhandled.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/metadata/resolve-metadata.ts
*/
async function allInOrder(promises) {
	for (const promise of promises) promise.catch(() => null);
	const results = [];
	for (const promise of promises) results.push(await promise);
	return results;
}
/**
* A segment's `parent` that records a rejection its resolver saw, through
* `await` or any other `then()`, so that an error the resolver took from
* `parent` can be told from its own, even when both are the same value.
*/
var ObservedParent = class extends Promise {
	static get [Symbol.species]() {
		return Promise;
	}
	rejection = null;
	/** Whether the resolver read it, and what to call when it first does. */
	read = false;
	onRead = null;
	then(onFulfilled, onRejected) {
		if (!this.read) {
			this.read = true;
			this.onRead?.();
		}
		return super.then(onFulfilled, (error) => {
			this.rejection = { error };
			if (onRejected) return onRejected(error);
			throw error;
		});
	}
};
function observeParent(parent) {
	const observed = new ObservedParent((resolveParent, rejectParent) => {
		parent.then(resolveParent, rejectParent);
	});
	Promise.prototype.then.call(observed, void 0, () => null);
	return observed;
}
function isPresent(value) {
	return value !== null && value !== void 0;
}
function resolveParallelLayoutParams(routeSegments, treePosition, params) {
	return resolveAppPageBranchParams(routeSegments, treePosition, params);
}
function hasGenerateMetadata(module) {
	return typeof module?.generateMetadata === "function";
}
function collectAppPageSearchParams(searchParams) {
	const pageSearchParams = searchParamsToRecord(searchParams);
	return {
		hasSearchParams: Object.keys(pageSearchParams).length > 0,
		pageSearchParams
	};
}
function createMetadataSources(metadataResults, routeSegments, layoutTreePositions, pageMetadata, includePageSource) {
	const metadataSources = metadataResults.map((metadata, index) => ({
		routeSegments: routeSegments.slice(0, layoutTreePositions[index] ?? 0),
		metadata
	}));
	if (includePageSource) metadataSources.push({
		routeSegments,
		metadata: pageMetadata
	});
	return metadataSources;
}
async function finalizeAppPageMetadata(metadata, metadataSources, options) {
	let resolvedMetadata = metadata;
	if (options.applyFileBasedMetadata && options.metadataRoutes.length > 0) try {
		resolvedMetadata = await options.applyFileBasedMetadata(metadata, options.routePath, options.params, options.metadataRoutes, {
			routeSegments: options.routeSegments ?? [],
			metadataSources,
			basePath: options.basePath ?? ""
		});
	} catch (error) {
		if (!options.fallbackOnFileMetadataError) throw error;
		console.error(`[vinext] File-based metadata resolution failed while rendering error boundary for ${options.routePath}:`, error);
	}
	return resolvedMetadata ? postProcessMetadata(resolvedMetadata) : null;
}
function createLayoutInputs(layoutModules, layoutTreePositions) {
	const layoutInputs = [];
	for (let index = 0; index < layoutModules.length; index++) {
		const layoutModule = layoutModules[index];
		if (!isPresent(layoutModule)) continue;
		layoutInputs.push({
			module: layoutModule,
			treePosition: layoutTreePositions[index] ?? 0
		});
	}
	return layoutInputs;
}
/** The walk's accumulated metadata, with its resolved titles as the shown strings. */
function toShownMetadata(accumulated) {
	const shown = (title) => typeof title === "object" && title ? title.absolute || void 0 : title;
	const result = { ...accumulated };
	if (typeof accumulated.title === "object") result.title = shown(accumulated.title);
	if (accumulated.openGraph) result.openGraph = {
		...accumulated.openGraph,
		title: shown(accumulated.openGraph.title)
	};
	if (accumulated.twitter) result.twitter = {
		...accumulated.twitter,
		title: shown(accumulated.twitter.title)
	};
	return result;
}
function getParallelRouteModules(parallelRoute) {
	return [...parallelRoute.layoutModules ?? [], parallelRoute.layoutModule].filter(isPresent);
}
function parallelRouteHasDynamicMetadata(parallelRoute) {
	return getParallelRouteModules(parallelRoute).some(hasGenerateMetadata) || hasGenerateMetadata(parallelRoute.pageModule);
}
function createRouteHeadBranch(layoutInputs, routeSegments, params, pageModule) {
	const segments = layoutInputs.map((layoutInput) => ({
		besidePage: layoutInput.treePosition >= routeSegments.length,
		module: layoutInput.module,
		moduleRoute: createAppMetadataModuleRoute(routeSegments.slice(0, layoutInput.treePosition), "layout"),
		page: false,
		params: resolveAppPageSegmentParams(routeSegments, layoutInput.treePosition, params)
	}));
	if (pageModule) segments.push({
		module: pageModule,
		moduleRoute: createAppMetadataModuleRoute(routeSegments, "page"),
		page: true,
		params
	});
	return {
		routeSegments,
		segments
	};
}
function createParallelRouteHeadBranch(parallelRoute, fallbackParams, fallbackRouteSegments) {
	const params = parallelRoute.params ?? fallbackParams;
	const routeSegments = parallelRoute.routeSegments ?? fallbackRouteSegments;
	const moduleRoutePrefixSegments = parallelRoute.moduleRoutePrefixSegments ?? [];
	const moduleRouteSegments = parallelRoute.moduleRouteSegments ?? routeSegments;
	const layoutTreePositions = parallelRoute.layoutTreePositions ?? [];
	const layoutParams = parallelRoute.layoutParams ?? [];
	const segments = getParallelRouteModules(parallelRoute).map((module, index) => ({
		besidePage: parallelRoute.layoutsBesidePage?.[index] ?? false,
		module,
		moduleRoute: createAppMetadataModuleRoute([...moduleRoutePrefixSegments, ...moduleRouteSegments.slice(0, layoutTreePositions[index] ?? 0)], "layout"),
		page: false,
		params: layoutParams[index] ?? resolveParallelLayoutParams(routeSegments, layoutTreePositions[index] ?? 0, params)
	}));
	if (parallelRoute.pageModule) segments.push({
		module: parallelRoute.pageModule,
		moduleRoute: createAppMetadataModuleRoute([...moduleRoutePrefixSegments, ...moduleRouteSegments], "page"),
		page: true,
		params
	});
	return {
		routeSegments,
		segments
	};
}
/** A hidden branch without the layouts it shares with its slot, which resolve once. */
function createHiddenHeadBranch(hidden, slot, fallbackParams, fallbackRouteSegments) {
	const branch = createParallelRouteHeadBranch(hidden.route, fallbackParams, fallbackRouteSegments);
	const sharedLayoutCount = slot ? Math.min(hidden.sharedLayoutCount, slot.segments.filter((segment) => !segment.page).length) : 0;
	return {
		parallelRouteIndex: slot ? hidden.parallelRouteIndex : -1,
		routeSegments: branch.routeSegments,
		segments: branch.segments.filter((segment, index) => segment.page || index >= sharedLayoutCount),
		sharedLayoutCount
	};
}
/**
* Start an item with everything resolved before it as `parent`, and merge its
* value into that once both settle. Like Next.js's getResult, the resolver
* starts now; like its accumulateMetadata and accumulateViewport, the merge
* waits for the items before it, and its failure is the item's own error.
*
* With `deferParentErrors`, `error` never waits on `parent`: what can only be
* known after it goes to `deferredError` instead.
*/
function startAppPageHeadItem(kind, segment, parent, deferParentErrors = false, stashed = parent) {
	const observedParent = observeParent(parent);
	const parentRead = new Promise((resolve) => {
		observedParent.onRead = () => resolve(null);
	});
	const result = kind.resolve(segment, observedParent);
	result.catch(() => null);
	const resolved = parent.then((resolvedParent) => stashed.then((resolvedStashed) => result.then((value) => value ? kind.merge(resolvedParent, value, resolvedStashed) : resolvedParent)));
	resolved.catch(() => null);
	const mergeError = result.then((value) => value ? parent.then(() => resolved.then(() => null), () => null) : null, () => null);
	const ownError = result.then(() => null, (error) => {
		const rejection = observedParent.rejection;
		if (rejection && Object.is(rejection.error, error)) return null;
		throw error;
	});
	mergeError.catch(() => null);
	ownError.catch(() => null);
	if (!deferParentErrors) {
		const error = ownError.then(() => mergeError);
		error.catch(() => null);
		return {
			deferredError: null,
			error,
			resolved,
			result
		};
	}
	const readFirst = result.then(() => observedParent.read, () => observedParent.read);
	const error = Promise.race([parentRead, readFirst.then((read) => read ? null : ownError)]);
	const deferredError = readFirst.then((read) => read ? ownError.then(() => mergeError) : mergeError);
	error.catch(() => null);
	deferredError.catch(() => null);
	return {
		deferredError,
		error,
		resolved,
		result
	};
}
/**
* Start metadata or viewport for every item, then merge their values one at
* a time, in loader-tree order, as Next.js's prerenderMetadata and
* accumulateMetadata (and their viewport twins) do. Next.js walks the tree
* depth first, `children` before the named slots: the route's layouts and
* page, then each slot's. A hidden branch starts in its slot's place, after
* the layouts they share, from everything resolved there, and its values stay
* out of the shown head.
*
* The items of a hidden branch and of the slot at `outletIndex` are the
* slot's. Like Next.js, which throws only the first error, an error of theirs
* counts only once everything before their branch resolved: one before it
* belongs to that earlier item, and never also throws inside the slot.
*
* The route's errors never wait on the outlet branch, whose resolvers may
* never settle. A route item after it counts its resolver's error in place
* until the resolver reads `parent`; what is only known after `parent`, a
* failed merge or an error after reading it, is deferred until every route
* error in place is known.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/metadata/resolve-metadata.ts
*/
function walkAppPageHead(kind, route, slots, hiddenBranches, outletIndex) {
	const errors = [];
	const deferredErrors = [];
	let resolved = Promise.resolve(kind.initial);
	let slotBranchParent = null;
	let afterOutlet = false;
	const lastBranch = slots.at(-1) ?? route;
	const lastPage = lastBranch.segments.at(-1)?.page ? lastBranch.segments.at(-1) : void 0;
	const lastPageLayout = lastPage && lastBranch.segments.at(-2);
	let beforeLastPageLayout;
	const start = (segment, parent, stashed) => {
		const item = startAppPageHeadItem(kind, segment, parent, !slotBranchParent && afterOutlet, stashed);
		if (item.deferredError) deferredErrors.push(item.deferredError);
		if (slotBranchParent) {
			const error = slotBranchParent.then(() => item.error, () => null);
			error.catch(() => null);
			errors.push({
				error,
				owner: "slot"
			});
		} else errors.push({
			error: item.error,
			owner: "route"
		});
		return item;
	};
	const startShown = (segment) => {
		if (segment === lastPageLayout && segment.besidePage) beforeLastPageLayout = resolved;
		const item = start(segment, resolved, segment === lastPage ? beforeLastPageLayout : void 0);
		resolved = item.resolved;
		return item.result;
	};
	const startHidden = (parallelRouteIndex, sharedLayoutCount) => {
		for (const hidden of hiddenBranches) {
			if (hidden.parallelRouteIndex !== parallelRouteIndex || hidden.sharedLayoutCount !== sharedLayoutCount) continue;
			const shownBranchParent = slotBranchParent;
			slotBranchParent = resolved;
			let parent = resolved;
			for (const segment of hidden.segments) parent = start(segment, parent).resolved;
			slotBranchParent = shownBranchParent;
		}
	};
	const routeResults = route.segments.map(startShown);
	const slotResults = slots.map((slot, index) => {
		slotBranchParent = index === outletIndex ? resolved : null;
		let layoutCount = 0;
		const results = slot.segments.map((segment) => {
			startHidden(index, layoutCount);
			if (!segment.page) layoutCount++;
			return startShown(segment);
		});
		if (!slot.segments.at(-1)?.page) startHidden(index, layoutCount);
		slotBranchParent = null;
		if (index === outletIndex && results.length > 0) afterOutlet = true;
		return results;
	});
	startHidden(-1, 0);
	return {
		deferredErrors,
		errors,
		resolved,
		route: routeResults,
		slots: slotResults
	};
}
/**
* Resolve an explicit metadata-source sequence.
*
* Route-specific conventions own source selection and ordering. This resolver
* only supplies each source with its accumulated parent, merges the results,
* and applies file-based metadata at the end.
*/
function resolveOrderedAppPageMetadata(options) {
	return runWithFetchDedupe(async () => {
		const metadataPromises = [];
		let accumulatedEntriesPromise = Promise.resolve([]);
		for (const source of options.sources) {
			const parentPromise = accumulatedEntriesPromise.then((entries) => entries.length > 0 ? mergeParentMetadataEntries(entries) : {});
			const metadataPromise = resolveModuleMetadata(source.moduleRoute, source.module, source.params, source.searchParams, parentPromise, source.searchParamsObserver);
			metadataPromises.push(metadataPromise);
			metadataPromise.catch(() => null);
			accumulatedEntriesPromise = Promise.all([accumulatedEntriesPromise, metadataPromise]).then(([entries, metadata]) => metadata ? [...entries, { metadata }] : entries);
			accumulatedEntriesPromise.catch(() => null);
		}
		const [metadataEntries, metadataResults] = await Promise.all([accumulatedEntriesPromise, Promise.all(metadataPromises)]);
		const metadataSources = options.sources.flatMap((source, index) => {
			const metadata = metadataResults[index] ?? null;
			return metadata || source.includeWhenEmpty ? [{
				metadata,
				routeSegments: source.routeSegments
			}] : [];
		});
		return finalizeAppPageMetadata(metadataEntries.length > 0 ? mergeMetadataEntries(metadataEntries) : null, metadataSources, options);
	});
}
async function resolveAppPageHead(options) {
	const prepared = prepareAppPageHead(options);
	const [metadata, viewport] = await Promise.all([prepared.metadata, prepared.viewport]);
	return {
		hasDynamicMetadata: prepared.hasDynamicMetadata,
		hasSearchParams: prepared.hasSearchParams,
		metadata,
		pageSearchParams: prepared.pageSearchParams,
		viewport
	};
}
/**
* Whether any segment of the page's head exports `generateMetadata()`. Known
* from the modules alone, so callers can place the head before resolving it.
*/
function hasAppPageDynamicMetadata(options) {
	return options.layoutModules.some(hasGenerateMetadata) || hasGenerateMetadata(options.pageModule) || (options.parallelRoutes ?? []).some(parallelRouteHasDynamicMetadata) || (options.hiddenParallelRoutes ?? []).some((hidden) => parallelRouteHasDynamicMetadata(hidden.route));
}
/**
* Start metadata and viewport resolution without coupling their completion.
*
* Live document renders can place the metadata promise behind Suspense while
* still waiting for viewport tags before the shell is emitted. Blocking
* callers use {@link resolveAppPageHead} and observe the same result as before.
*/
function prepareAppPageHead(options) {
	return runWithFetchDedupe(() => prepareAppPageHeadInner(options));
}
function prepareAppPageHeadInner(options) {
	const routeSegments = options.routeSegments ?? [];
	const layoutTreePositions = options.layoutTreePositions ?? [];
	const layoutInputs = createLayoutInputs(options.layoutModules, layoutTreePositions);
	const layoutSourcePositions = layoutInputs.map((input) => input.treePosition);
	const { hasSearchParams, pageSearchParams } = collectAppPageSearchParams(options.searchParams);
	const parallelRoutes = options.parallelRoutes ?? [];
	const route = createRouteHeadBranch(layoutInputs, routeSegments, options.params, options.pageModule);
	const slots = parallelRoutes.map((parallelRoute) => createParallelRouteHeadBranch(parallelRoute, options.params, routeSegments));
	const hiddenBranches = (options.hiddenParallelRoutes ?? []).map((hidden) => createHiddenHeadBranch(hidden, slots[hidden.parallelRouteIndex], options.params, routeSegments));
	const outletIndex = options.outletParallelRouteIndex != null && options.outletParallelRouteIndex in slots ? options.outletParallelRouteIndex : -1;
	const segmentSearchParams = (segment) => segment.page ? pageSearchParams : void 0;
	const segmentSearchParamsObserver = (segment) => segment.page ? options.searchParamsObserver : void 0;
	const metadataWalk = walkAppPageHead({
		initial: {},
		merge: (resolved, metadata, stashed) => {
			try {
				return mergeParentMetadataEntries(resolved === stashed ? [{ metadata: resolved }, { metadata }] : [
					{ metadata: stashed },
					{
						isPage: true,
						metadata: resolved
					},
					{ metadata }
				]);
			} catch (error) {
				throw tagAppPageMetadataError(error);
			}
		},
		resolve: (segment, parent) => resolveModuleMetadata(segment.moduleRoute, segment.module, segment.params, segmentSearchParams(segment), parent, segmentSearchParamsObserver(segment))
	}, route, slots, hiddenBranches, outletIndex);
	const viewportWalk = walkAppPageHead({
		initial: mergeViewport([]),
		merge: (resolved, viewport) => mergeViewport([resolved, viewport]),
		resolve: (segment, parent) => resolveModuleViewport(segment.module, segment.params, segmentSearchParams(segment), parent, segmentSearchParamsObserver(segment))
	}, route, slots, hiddenBranches, outletIndex);
	const hasDynamicMetadata = hasAppPageDynamicMetadata(options);
	const metadata = metadataWalk.resolved.then(async (accumulated) => {
		const [routeResults, slotResults] = await Promise.all([Promise.all(metadataWalk.route), Promise.all(metadataWalk.slots.map((results) => Promise.all(results)))]);
		const layoutMetadataResults = routeResults.slice(0, layoutInputs.length);
		const pageMetadata = options.pageModule ? routeResults[layoutInputs.length] ?? null : null;
		const hasMetadata = [...routeResults, ...slotResults.flat()].some(isPresent);
		const metadataSources = createMetadataSources(layoutMetadataResults, routeSegments, layoutSourcePositions, pageMetadata, Boolean(options.pageModule));
		metadataSources.push(...slotResults.flatMap((results, index) => results.map((entry) => ({
			metadata: entry,
			routeSegments: slots[index].routeSegments
		}))));
		return finalizeAppPageMetadata(hasMetadata ? toShownMetadata(accumulated) : null, metadataSources, options);
	});
	const viewport = viewportWalk.resolved;
	metadata.catch(() => null);
	viewport.catch(() => null);
	const metadataHeadError = metadataWalk.resolved.then(() => metadata.then(() => null), () => null);
	const headErrorOwner = outletIndex === -1 ? "route" : "slot";
	const errorsOf = (owner) => {
		const walkErrors = (walk, headErrors) => allInOrder([...walk.errors.flatMap((item) => item.owner === owner ? [item.error] : []), ...headErrors]).then(() => owner === "route" ? allInOrder(walk.deferredErrors) : null);
		return Promise.all([walkErrors(metadataWalk, headErrorOwner === owner ? [metadataHeadError] : []), walkErrors(viewportWalk, [])]).then(() => null);
	};
	const hiddenErrors = errorsOf("slot");
	hiddenErrors.catch(() => null);
	const routeErrors = errorsOf("route");
	routeErrors.catch(() => null);
	return {
		hasDynamicMetadata,
		hasSearchParams,
		hiddenErrors,
		metadata,
		pageSearchParams,
		routeErrors,
		viewport
	};
}
//#endregion
export { collectAppPageSearchParams, hasAppPageDynamicMetadata, prepareAppPageHead, resolveActiveParallelRouteHeadInputs, resolveAppPageHead, resolveInterceptLayoutsBesidePage, resolveOrderedAppPageMetadata, slotInterceptKeepsSourceHead };
