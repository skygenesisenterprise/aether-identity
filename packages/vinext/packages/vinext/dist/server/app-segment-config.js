import { compareFolderNames } from "../utils/compare.js";
import { isEdgeApiRuntime } from "./edge-api-runtime.js";
//#region src/server/app-segment-config.ts
const DYNAMIC_VALUES = /* @__PURE__ */ new Set([
	"auto",
	"error",
	"force-dynamic",
	"force-static"
]);
const FETCH_CACHE_VALUES = /* @__PURE__ */ new Set([
	"auto",
	"default-cache",
	"default-no-store",
	"force-cache",
	"force-no-store",
	"only-cache",
	"only-no-store"
]);
function isRouteSegmentDynamic(value) {
	return DYNAMIC_VALUES.has(value);
}
function isRouteSegmentFetchCache(value) {
	return FETCH_CACHE_VALUES.has(value);
}
function isRouteSegmentRuntime(value) {
	return value === "edge" || value === "experimental-edge" || value === "nodejs";
}
function resolveRevalidateSeconds(current, value) {
	if (value === false) {
		if (current === null) return Infinity;
		return current === Infinity ? Infinity : current;
	}
	if (typeof value !== "number") return current;
	if (current === null) return value;
	return value < current ? value : current;
}
function resolveDynamicStaleTimeSeconds(current, value) {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return current;
	return current === void 0 ? value : Math.min(current, value);
}
function isDynamicSegment(segment) {
	return segment.startsWith("[") && segment.endsWith("]");
}
function resolveSegmentConfigOwnerPosition(routeSegments, treePosition) {
	let ownerPosition = Math.min(treePosition - 1, routeSegments.length - 1);
	while (ownerPosition >= 0) {
		const segment = routeSegments[ownerPosition];
		if (!segment.startsWith("@") && !(segment.startsWith("(") && segment.endsWith(")"))) break;
		ownerPosition -= 1;
	}
	return ownerPosition;
}
function getParallelSegments(options) {
	if (!options.parallelBranches) return options.parallelSegments ?? [];
	return options.parallelBranches.flatMap((branch) => branch ? [
		branch.layout,
		...branch.configLayouts ?? [],
		branch.page
	] : []);
}
/** Resolve the effective `dynamic` mode using the same traversal semantics as rendering. */
function resolveAppPageDynamicConfig(options) {
	const segments = [...options.layouts ?? [], options.page];
	const parallelSegments = getParallelSegments(options);
	let dynamicConfig;
	let hasForceDynamic = false;
	for (const segment of segments) {
		if (!isRouteSegmentDynamic(segment?.dynamic)) continue;
		if (segment.dynamic === "force-dynamic") hasForceDynamic = true;
		dynamicConfig = hasForceDynamic ? "force-dynamic" : segment.dynamic;
	}
	for (const segment of parallelSegments) if (segment?.dynamic === "force-dynamic") {
		hasForceDynamic = true;
		dynamicConfig = "force-dynamic";
	} else if (dynamicConfig === void 0 && isRouteSegmentDynamic(segment?.dynamic)) dynamicConfig = segment.dynamic;
	return dynamicConfig;
}
function resolveDynamicParamsConfig(options) {
	const parallelSegments = getParallelSegments(options);
	const segments = [
		...options.layouts ?? [],
		options.page,
		...parallelSegments
	];
	let dynamicParamsConfig;
	for (const segment of segments) if (segment?.dynamicParams === false) dynamicParamsConfig = false;
	else if (segment?.dynamicParams === true && dynamicParamsConfig !== false) dynamicParamsConfig = true;
	if (dynamicParamsConfig !== false || !options.routeSegments) return dynamicParamsConfig;
	const routeSegments = options.routeSegments;
	let lastDynamicPosition = -1;
	for (let index = routeSegments.length - 1; index >= 0; index--) if (isDynamicSegment(routeSegments[index])) {
		lastDynamicPosition = index;
		break;
	}
	if (lastDynamicPosition < 0) return dynamicParamsConfig;
	const layouts = options.layouts ?? [];
	const layoutPositions = options.layoutTreePositions ?? [];
	let lastDynamicSegmentIsStaticOnly = false;
	let lastDynamicSegmentHasStaticParams = false;
	layouts.forEach((layout, index) => {
		if (resolveSegmentConfigOwnerPosition(routeSegments, layoutPositions[index] ?? 0) !== lastDynamicPosition) return;
		if (layout?.dynamicParams === false) lastDynamicSegmentIsStaticOnly = true;
		if (typeof layout?.generateStaticParams === "function") lastDynamicSegmentHasStaticParams = true;
	});
	if (options.page?.dynamicParams === false) lastDynamicSegmentIsStaticOnly = true;
	if (typeof options.page?.generateStaticParams === "function") lastDynamicSegmentHasStaticParams = true;
	for (const branch of options.parallelBranches ?? []) {
		if (!branch) continue;
		const branchStartPosition = routeSegments.length - (branch.routeSegments?.length ?? 0);
		const checkSegment = (segment, ownerPosition) => {
			if (ownerPosition !== lastDynamicPosition) return;
			if (segment?.dynamicParams === false) lastDynamicSegmentIsStaticOnly = true;
			if (typeof segment?.generateStaticParams === "function") lastDynamicSegmentHasStaticParams = true;
		};
		checkSegment(branch.layout, branchStartPosition - 1);
		branch.configLayouts?.forEach((layout, index) => {
			checkSegment(layout, branchStartPosition + (branch.configLayoutTreePositions?.[index] ?? 0) - 1);
		});
		checkSegment(branch.page, branchStartPosition + (branch.routeSegments?.length ?? 0) - 1);
	}
	if (!options.parallelBranches) for (const segment of parallelSegments) {
		if (segment?.dynamicParams === false) lastDynamicSegmentIsStaticOnly = true;
		if (typeof segment?.generateStaticParams === "function") lastDynamicSegmentHasStaticParams = true;
	}
	return lastDynamicSegmentIsStaticOnly || lastDynamicSegmentHasStaticParams ? false : void 0;
}
function isCacheFetchCacheMode(value) {
	return value === "default-cache" || value === "force-cache" || value === "only-cache";
}
function describeFetchCacheConflict(value) {
	return `Route segment config has incompatible fetchCache values including "${value}".`;
}
/**
* Resolve the route segment config that applies to an App page route.
*
* Next.js collects config from every segment in the loader tree and reduces it
* into the effective route config. The generated vinext entry already knows
* the concrete layout/page modules for a route, so it should only describe
* those modules and delegate the behavior to this helper.
*/
function resolveAppPageSegmentConfig(options) {
	const segments = [...options.layouts ?? [], options.page];
	const parallelSegments = getParallelSegments(options);
	const dynamicConfig = resolveAppPageDynamicConfig(options);
	const config = {
		...dynamicConfig === void 0 ? {} : { dynamicConfig },
		revalidateSeconds: null
	};
	config.dynamicParamsConfig = resolveDynamicParamsConfig(options);
	let hasForceCache = false;
	let hasForceNoStore = false;
	let hasOnlyCache = false;
	let hasOnlyNoStore = false;
	let hasParentDefaultNoStore = false;
	const primaryRuntime = resolveAppPageStaticGenerationRuntime(segments.map((segment) => segment?.runtime));
	if (primaryRuntime !== void 0) config.runtime = primaryRuntime;
	for (const segment of segments) {
		if (!segment) continue;
		if (isRouteSegmentFetchCache(segment.fetchCache)) {
			const fetchCache = segment.fetchCache;
			if (hasParentDefaultNoStore && (fetchCache === "auto" || isCacheFetchCacheMode(fetchCache))) throw new Error(describeFetchCacheConflict(fetchCache));
			if (fetchCache === "force-cache") hasForceCache = true;
			if (fetchCache === "force-no-store") hasForceNoStore = true;
			if (fetchCache === "only-cache") hasOnlyCache = true;
			if (fetchCache === "only-no-store") hasOnlyNoStore = true;
			if (hasForceCache && hasForceNoStore || !hasForceCache && !hasForceNoStore && hasOnlyCache && hasOnlyNoStore) throw new Error(describeFetchCacheConflict(fetchCache));
			if (fetchCache === "default-no-store") hasParentDefaultNoStore = true;
			if (hasForceCache) config.fetchCache = "force-cache";
			else if (hasForceNoStore) config.fetchCache = "force-no-store";
			else if (hasOnlyCache) config.fetchCache = "only-cache";
			else if (hasOnlyNoStore) config.fetchCache = "only-no-store";
			else config.fetchCache = fetchCache;
		}
		config.revalidateSeconds = resolveRevalidateSeconds(config.revalidateSeconds, segment.revalidate);
	}
	for (const segment of parallelSegments) {
		if (!segment) continue;
		if (config.runtime === void 0 && isRouteSegmentRuntime(segment.runtime)) config.runtime = segment.runtime;
		if (isRouteSegmentFetchCache(segment.fetchCache)) {
			const fetchCache = segment.fetchCache;
			if (hasParentDefaultNoStore && (fetchCache === "auto" || isCacheFetchCacheMode(fetchCache))) throw new Error(describeFetchCacheConflict(fetchCache));
			if (fetchCache === "force-cache") hasForceCache = true;
			if (fetchCache === "force-no-store") hasForceNoStore = true;
			if (fetchCache === "only-cache") hasOnlyCache = true;
			if (fetchCache === "only-no-store") hasOnlyNoStore = true;
			if (hasForceCache && hasForceNoStore || !hasForceCache && !hasForceNoStore && hasOnlyCache && hasOnlyNoStore) throw new Error(describeFetchCacheConflict(fetchCache));
			if (fetchCache === "default-no-store") hasParentDefaultNoStore = true;
			if (hasForceCache) config.fetchCache = "force-cache";
			else if (hasForceNoStore) config.fetchCache = "force-no-store";
			else if (hasOnlyCache) config.fetchCache = "only-cache";
			else if (hasOnlyNoStore) config.fetchCache = "only-no-store";
			else if (config.fetchCache === void 0) config.fetchCache = fetchCache;
		}
		config.revalidateSeconds = resolveRevalidateSeconds(config.revalidateSeconds, segment.revalidate);
	}
	for (const segment of [options.page, ...options.parallelPages ?? []]) {
		if (!segment) continue;
		config.dynamicStaleTimeSeconds = resolveDynamicStaleTimeSeconds(config.dynamicStaleTimeSeconds, segment.unstable_dynamicStaleTime);
	}
	if (config.dynamicConfig === "force-dynamic") config.revalidateSeconds = 0;
	if (config.fetchCache === void 0) {
		if (config.dynamicConfig === "error") config.fetchCache = "only-cache";
	}
	return config;
}
function resolveAppPageFetchCacheMode(options) {
	return resolveAppPageSegmentConfig(options).fetchCache ?? null;
}
/**
* Resolve the `fetchCache` segment config exported by a route handler module.
*
* Route handlers have no layout chain, so the module's own export applies
* directly. Mirrors upstream's app-route module, which copies
* `userland.fetchCache` into the work store before invoking the handler.
*/
function resolveAppRouteHandlerFetchCacheMode(handler) {
	return isRouteSegmentFetchCache(handler.fetchCache) ? handler.fetchCache : null;
}
function isEdgeRuntime(runtime) {
	return isEdgeApiRuntime(runtime);
}
/**
* Resolve a `runtime` from a chain of segment values, outermost first: the
* last valid value wins, as a child's value wins over its parent's.
* `collectAppPageStaticGenerationRuntimes` supplies the value Next.js uses to
* decide whether a page can be statically generated.
*/
function resolveAppPageStaticGenerationRuntime(values) {
	let runtime;
	for (const value of values) if (isRouteSegmentRuntime(value)) runtime = value;
	return runtime;
}
/**
* Where the children slot renders its `default` instead of a page: the
* main-tree position of the folder that owns it. `null` when children renders
* a page.
*/
function resolveChildrenDefaultTreePosition(childrenSlot) {
	if (!childrenSlot || childrenSlot.state === "active") return null;
	return treePathDepth(childrenSlot.ownerTreePath);
}
function treePathDepth(treePath) {
	return treePath.split("/").filter(Boolean).length;
}
/**
* The `runtime` Next.js's default build (Turbopack) derives for an App page,
* for `resolveAppPageStaticGenerationRuntime`. It reads the whole loader tree:
* at each node the values of every parallel branch (children, matched slots
* and slots that render `default`) merge, and a conflict fails the build; the
* node's own layout, page or default module then fills in only an unset value.
* So an edge slot page next to a Node children page makes the route edge.
* https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/segment_config.rs#L1323-L1357
* https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/next_app/app_page_entry.rs#L40-L41
*/
function collectAppPageStaticGenerationRuntimes(options) {
	const segments = collectAppPageStaticParamsWalkSegments(options);
	const isAt = (segment, treePath) => segment.treePath.length === treePath.length && treePath.every((index, depth) => segment.treePath[depth] === index);
	const resolveAt = (treePath) => {
		let runtime;
		for (const segment of segments) if (segment.treePath.length === treePath.length + 1 && treePath.every((index, depth) => segment.treePath[depth] === index)) runtime = mergeParallelRuntime(runtime, resolveAt(segment.treePath));
		if (runtime !== void 0) return runtime;
		const segmentModule = segments.find((segment) => isAt(segment, treePath))?.identity[1];
		return resolveAppPageStaticGenerationRuntime([segmentModule?.runtime]);
	};
	return [resolveAt([])];
}
/**
* Merge a parallel branch's runtime into its siblings'. Next.js fails the
* build when two siblings set different values; the edge one is kept here,
* since it keeps the route out of static generation either way.
*/
function mergeParallelRuntime(current, sibling) {
	if (current === void 0) return sibling;
	if (sibling === void 0 || current === sibling) return current;
	return isEdgeRuntime(current) ? current : sibling;
}
function compareTreePaths(a, b) {
	if (a.length !== b.length) return a.length - b.length;
	for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return a[index] - b[index];
	return 0;
}
/**
* Whether `generateStaticParams` is exported at or below the route's last
* dynamic segment: by that segment's layout, a deeper layout, or the page.
* Next.js classifies such a route as SSG (static generation with an on-demand
* fallback). A dynamic-segment route without it is dynamic (ƒ) and is never
* full-page cached.
*
* Port of Next.js's `lastDynamicSegmentHadGenerateStaticParams` walk: segments
* are visited breadth-first, a dynamic segment without `generateStaticParams`
* clears the flag, and any segment with it sets the flag.
* https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/static-paths/app.ts#L926-L935
* https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/segment-config/app/app-segments.ts#L72-L126
*/
function lastDynamicSegmentHasGenerateStaticParams(segments) {
	const visited = [];
	const ordered = [...segments].sort((a, b) => compareTreePaths(a.treePath, b.treePath));
	let hasGenerateStaticParams = false;
	for (const segment of ordered) {
		const [name, file] = segment.identity;
		if (visited.some(([seenName, seenFile]) => seenName === name && seenFile === file)) continue;
		visited.push(segment.identity);
		if (segment.dynamic && !segment.generateStaticParams) hasGenerateStaticParams = false;
		else if (segment.generateStaticParams) hasGenerateStaticParams = true;
	}
	return hasGenerateStaticParams;
}
const PAGE_SEGMENT_NAME = "__PAGE__";
function hasGenerateStaticParamsExport(segment) {
	return typeof segment?.generateStaticParams === "function";
}
const DEFAULT_SEGMENT_NAME = "__DEFAULT__";
/**
* Collect the loader-tree segments of an App page route from its layout, page
* and parallel-slot modules, for `lastDynamicSegmentHasGenerateStaticParams`.
*
* Children follow the loader tree Next.js's default build (Turbopack) makes:
* `children` first, then every slot in folder-name order, whether it matched
* a page or renders `default`. A default slot is a single `__DEFAULT__`
* segment without the slot's layout.
* https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/app_structure.rs#L1489-L1511
* https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/app_structure.rs#L1515-L1548
*/
function collectAppPageStaticParamsWalkSegments(options) {
	const childrenDefaultPosition = resolveChildrenDefaultTreePosition(options.childrenSlot);
	const routeSegments = childrenDefaultPosition === null ? options.routeSegments ?? [] : (options.routeSegments ?? []).slice(0, childrenDefaultPosition);
	const layoutsByPosition = /* @__PURE__ */ new Map();
	options.layouts?.forEach((layout, index) => {
		if (layout) layoutsByPosition.set(options.layoutTreePositions?.[index] ?? 0, layout);
	});
	const branchesByOwner = /* @__PURE__ */ new Map();
	for (const branch of options.parallelBranches ?? []) {
		if (!branch) continue;
		const owner = Math.min(branch.ownerTreePosition ?? routeSegments.length - (branch.isDefault ? 0 : (branch.routeSegments ?? []).length), routeSegments.length);
		branchesByOwner.set(owner, [...branchesByOwner.get(owner) ?? [], branch]);
	}
	const segments = [];
	let treePath = [];
	for (let position = 0; position <= routeSegments.length + 1; position++) {
		if (position <= routeSegments.length) {
			const name = position === 0 ? "" : routeSegments[position - 1];
			const layout = layoutsByPosition.get(position);
			segments.push({
				dynamic: position > 0 && isDynamicSegment(name),
				generateStaticParams: hasGenerateStaticParamsExport(layout),
				identity: [name, layout],
				treePath
			});
		} else {
			segments.push({
				dynamic: false,
				generateStaticParams: hasGenerateStaticParamsExport(options.page),
				identity: [PAGE_SEGMENT_NAME, options.page ?? void 0],
				treePath
			});
			break;
		}
		[...branchesByOwner.get(position) ?? []].sort((a, b) => compareFolderNames(a.name ?? "", b.name ?? "")).forEach((branch, index) => {
			const slotPath = [...treePath, index + 1];
			if (branch.isDefault) segments.push({
				dynamic: false,
				generateStaticParams: hasGenerateStaticParamsExport(branch.page),
				identity: [DEFAULT_SEGMENT_NAME, branch.page ?? void 0],
				treePath: slotPath
			});
			else segments.push(...collectActiveSlotSegments(branch, slotPath));
		});
		if (position === childrenDefaultPosition) {
			segments.push({
				dynamic: false,
				generateStaticParams: hasGenerateStaticParamsExport(options.page),
				identity: [DEFAULT_SEGMENT_NAME, options.page ?? void 0],
				treePath: [...treePath, 0]
			});
			break;
		}
		treePath = [...treePath, 0];
	}
	return segments;
}
function collectActiveSlotSegments(branch, slotPath) {
	const branchSegments = branch.routeSegments ?? [];
	const configLayoutsByPosition = /* @__PURE__ */ new Map();
	branch.configLayouts?.forEach((layout, index) => {
		if (layout) configLayoutsByPosition.set(branch.configLayoutTreePositions?.[index] ?? 0, layout);
	});
	const segments = [{
		dynamic: false,
		generateStaticParams: hasGenerateStaticParamsExport(branch.layout),
		identity: [`@${branch.name ?? ""}`, branch.layout ?? void 0],
		treePath: slotPath
	}];
	const depth = Math.max(branchSegments.length, ...branch.configLayoutTreePositions ?? []);
	let treePath = [...slotPath];
	for (let index = 0; index < depth; index++) {
		treePath = [...treePath, 0];
		const name = branchSegments[index];
		const layout = configLayoutsByPosition.get(index + 1);
		segments.push({
			dynamic: name !== void 0 && isDynamicSegment(name),
			generateStaticParams: hasGenerateStaticParamsExport(layout),
			identity: [name ?? "", layout],
			treePath
		});
	}
	segments.push({
		dynamic: false,
		generateStaticParams: hasGenerateStaticParamsExport(branch.page),
		identity: [PAGE_SEGMENT_NAME, branch.page ?? void 0],
		treePath: [...treePath, 0]
	});
	return segments;
}
/**
* Whether an App page route exports `generateStaticParams` at or below its last
* dynamic segment, read from its layout, page and parallel-slot modules.
*/
function hasAppPageGenerateStaticParamsAtLastDynamicSegment(options) {
	return lastDynamicSegmentHasGenerateStaticParams(collectAppPageStaticParamsWalkSegments(options));
}
/**
* Whether Next.js would classify an App page route as static or SSG from its
* config alone. Only such routes are full-page cache candidates; every other
* route renders per request with real values and is never ISR-cached.
*
* - `runtime = "edge"` disables static generation, whatever else the route
*   sets.
* - `dynamic = "force-dynamic"` and `revalidate = 0` are dynamic.
* - `dynamic = "force-static"` and `dynamic = "error"` are static.
* - Otherwise a route is static when it has no dynamic segments, or when
*   `generateStaticParams` sits at or below its last dynamic segment.
*
* Next.js also treats a route as SSG when an ancestor's `generateStaticParams`
* returns every pathname param (`hadAllParamsGenerated`). That depends on the
* generator's output, which vinext doesn't compute per request, so such a
* route is treated as dynamic here. Adding `generateStaticParams` to the last
* dynamic segment (even returning `[]`) opts it in, on both.
*
* https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/index.ts#L2333-L2408
*/
function isAppPageStaticEligible(options) {
	if (options.isStaticGenerationEdgeRuntime) return false;
	if (options.dynamicConfig === "force-dynamic" || options.revalidateSeconds === 0) return false;
	if (options.dynamicConfig === "force-static" || options.dynamicConfig === "error") return true;
	return !options.isDynamicRoute || options.hasGenerateStaticParams;
}
//#endregion
export { collectAppPageStaticGenerationRuntimes, collectAppPageStaticParamsWalkSegments, hasAppPageGenerateStaticParamsAtLastDynamicSegment, isAppPageStaticEligible, isEdgeRuntime, lastDynamicSegmentHasGenerateStaticParams, resolveAppPageDynamicConfig, resolveAppPageFetchCacheMode, resolveAppPageSegmentConfig, resolveAppPageStaticGenerationRuntime, resolveAppRouteHandlerFetchCacheMode };
