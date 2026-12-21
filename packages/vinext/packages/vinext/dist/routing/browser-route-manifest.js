import { buildOptimisticRouteTrie } from "./optimistic-route-trie.js";
//#region src/routing/browser-route-manifest.ts
function createRouteIdFromPatternParts(patternParts) {
	return `route:/${patternParts.join("/")}`;
}
/**
* Route matching precedence of one pattern part, lower wins: the URL ending
* here, then a static, dynamic, catch-all and optional catch-all part.
*/
function patternPartRank(part) {
	if (part === void 0) return 0;
	if (!part.startsWith(":")) return 1;
	if (part.endsWith("+")) return 3;
	if (part.endsWith("*")) return 4;
	return 2;
}
/**
* Whether the router sends a URL pathname that both patterns match to the
* route handler: it wins at the first part whose kind differs. Two patterns
* that never differ would be the same route shape, which cannot hold both a
* handler and a page.
*/
function routeHandlerOutranks(handler, rendered) {
	for (let index = 0;; index++) {
		const handlerRank = patternPartRank(handler[index]);
		const renderedRank = patternPartRank(rendered[index]);
		if (handlerRank !== renderedRank) return handlerRank < renderedRank;
		if (handlerRank === 0 || handlerRank >= 3) return false;
	}
}
/**
* Whether the optimistic trie of the rendered routes predicts a rendered
* route that the route handler outranks for some URL pathname the handler
* pattern matches. The trie match descends one path and only backtracks to a
* catch-all on its way up, so this follows that path for every URL: a param
* segment either names one of the node's static children or none of them,
* and a catch-all takes any number of such segments.
*/
function triePredictsOutrankedRoute(trie, handler) {
	const lastPart = handler.at(-1);
	const isCatchAll = lastPart?.startsWith(":") === true && /[+*]$/.test(lastPart);
	const fixedLength = isCatchAll ? handler.length - 1 : handler.length;
	const minLength = lastPart?.endsWith("+") === true ? handler.length : fixedLength;
	const predict = (route) => route === null ? {
		outranked: false,
		unmatched: true
	} : {
		outranked: routeHandlerOutranks(handler, route.patternParts),
		unmatched: false
	};
	const afterOtherSegment = (node, depth) => {
		const dynamic = node.dynamicChild ? predictFrom(node.dynamicChild.node, depth) : {
			outranked: false,
			unmatched: true
		};
		if (!dynamic.unmatched) return dynamic;
		const fallback = predict(node.catchAllChild?.route ?? node.optionalCatchAllChild?.route ?? null);
		return {
			outranked: dynamic.outranked || fallback.outranked,
			unmatched: fallback.unmatched
		};
	};
	const predictFrom = (node, depth) => {
		const predictions = {
			outranked: false,
			unmatched: false
		};
		const add = (more) => {
			predictions.outranked ||= more.outranked;
			predictions.unmatched ||= more.unmatched;
		};
		if (isCatchAll ? depth >= minLength : depth === fixedLength) add(predict(node.route ?? node.optionalCatchAllChild?.route ?? null));
		if (depth < fixedLength && !handler[depth].startsWith(":")) {
			const child = node.staticChildren.get(handler[depth]);
			add(child ? predictFrom(child, depth + 1) : afterOtherSegment(node, depth + 1));
		} else if (depth < fixedLength || isCatchAll) {
			for (const child of node.staticChildren.values()) add(predictFrom(child, depth + 1));
			add(afterOtherSegment(node, depth + 1));
		}
		return predictions;
	};
	return predictFrom(trie, 0).outranked;
}
/**
* The browser only needs a route handler where the optimistic route trie of
* the rendered routes would predict a route the handler outranks: the matcher
* must find the handler there instead of rendering that route's shell. Any
* other handler URL matches no rendered route on the client, or one the
* router prefers, and its non-Flight response already turns the navigation
* into a document load, so shipping its path would only publish the app's
* API surface (issue #3624).
*/
function selectBrowserRoutes(routes) {
	const allRoutes = [...routes];
	const renderedTrie = buildOptimisticRouteTrie(allRoutes.filter((route) => route.routeHandlerId === null));
	return allRoutes.filter((route) => route.routeHandlerId === null || triePredictsOutrankedRoute(renderedTrie, route.patternParts));
}
/**
* The graph records the browser receives: the shipped routes, the rendered
* routes' slot bindings, and the layouts and root boundaries those and the
* interceptions reach. A shipped route handler only stops an optimistic
* match, and its non-Flight response never renders a tree, so it ships as a
* bare pattern; its layouts, slots and root boundary would only name its
* directories.
*/
function selectBrowserGraph(graph) {
	const routes = selectBrowserRoutes(graph.routes.values()).map((route) => route.routeHandlerId === null ? route : {
		...route,
		layoutIds: [],
		rootBoundaryId: null,
		slotIds: []
	});
	const renderedRouteIds = new Set(routes.filter((route) => route.routeHandlerId === null).map((route) => route.id));
	const slotBindings = [...graph.slotBindings.values()].filter((binding) => renderedRouteIds.has(binding.routeId));
	const layoutIds = /* @__PURE__ */ new Set([
		...routes.flatMap((route) => route.layoutIds),
		...slotBindings.flatMap((binding) => binding.ownerLayoutId ?? []),
		...[...graph.interceptions.values()].flatMap((interception) => interception.ownerLayoutId ?? [])
	]);
	const layouts = [...graph.layouts.values()].filter((layout) => layoutIds.has(layout.id));
	const rootBoundaryIds = new Set([...routes, ...layouts].flatMap((record) => record.rootBoundaryId ?? []));
	return {
		routes,
		layouts,
		slotBindings,
		rootBoundaries: [...graph.rootBoundaries.values()].filter((rootBoundary) => rootBoundaryIds.has(rootBoundary.id))
	};
}
function toBrowserRouteManifestWire(routeManifest) {
	const graph = routeManifest.segmentGraph;
	const browserGraph = selectBrowserGraph(graph);
	return {
		graphVersion: routeManifest.graphVersion,
		routes: browserGraph.routes.map((route) => ({
			...route.id === createRouteIdFromPatternParts(route.patternParts) ? {} : { id: route.id },
			patternParts: route.patternParts,
			isDynamic: route.isDynamic,
			paramNames: route.paramNames,
			rootBoundaryId: route.rootBoundaryId,
			pageId: route.pageId,
			layoutIds: route.layoutIds,
			slotIds: route.slotIds
		})),
		layouts: browserGraph.layouts.map((layout) => ({
			id: layout.id,
			patternParts: layout.patternParts,
			rootBoundaryId: layout.rootBoundaryId
		})),
		slotBindings: browserGraph.slotBindings.map((binding) => ({
			id: binding.id,
			routeId: binding.routeId,
			slotId: binding.slotId,
			ownerLayoutId: binding.ownerLayoutId,
			state: binding.state,
			routeSegments: binding.routeSegments,
			slotPatternParts: binding.slotPatternParts,
			slotParamNames: binding.slotParamNames
		})),
		interceptions: Array.from(graph.interceptions.values(), (interception) => ({
			id: interception.id,
			sourcePatternParts: interception.sourcePatternParts,
			targetPatternParts: interception.targetPatternParts,
			slotId: interception.slotId,
			ownerLayoutId: interception.ownerLayoutId,
			targetRouteId: interception.targetRouteId
		})),
		interceptionsBySlotId: Array.from(graph.interceptionsBySlotId, ([slotId, interceptions]) => [slotId, interceptions.map((interception) => interception.id)]),
		rootBoundaries: browserGraph.rootBoundaries.map((rootBoundary) => ({
			id: rootBoundary.id,
			treePath: rootBoundary.treePath
		}))
	};
}
function mapById(values) {
	return new Map(values.map((value) => [value.id, value]));
}
function decodeBrowserRouteManifest(wire) {
	const interceptions = mapById(wire.interceptions);
	return {
		graphVersion: wire.graphVersion,
		segmentGraph: {
			routes: mapById(wire.routes.map((route) => ({
				...route,
				id: route.id ?? createRouteIdFromPatternParts(route.patternParts)
			}))),
			layouts: mapById(wire.layouts),
			slotBindings: mapById(wire.slotBindings),
			interceptions,
			interceptionsBySlotId: new Map(wire.interceptionsBySlotId.map(([slotId, interceptionIds]) => [slotId, interceptionIds.flatMap((id) => interceptions.get(id) ?? [])])),
			rootBoundaries: mapById(wire.rootBoundaries)
		}
	};
}
//#endregion
export { decodeBrowserRouteManifest, toBrowserRouteManifestWire };
