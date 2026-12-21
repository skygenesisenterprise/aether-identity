import { buildParams } from "./utils.js";
//#region src/routing/optimistic-route-trie.ts
function createNode() {
	return {
		catchAllChild: null,
		dynamicChild: null,
		optionalCatchAllChild: null,
		route: null,
		staticChildren: /* @__PURE__ */ new Map()
	};
}
function buildOptimisticRouteTrie(routes, onDynamicSegmentConflict) {
	const root = createNode();
	for (const route of routes) {
		let node = root;
		const parts = route.patternParts;
		if (parts.length === 0) {
			node.route ??= route;
			continue;
		}
		for (const [index, part] of parts.entries()) {
			const isTerminal = index === parts.length - 1;
			if (part.startsWith(":") && part.endsWith("+")) {
				if (isTerminal && node.catchAllChild === null) node.catchAllChild = {
					paramName: part.slice(1, -1),
					route
				};
				break;
			}
			if (part.startsWith(":") && part.endsWith("*")) {
				if (isTerminal && node.optionalCatchAllChild === null) node.optionalCatchAllChild = {
					paramName: part.slice(1, -1),
					route
				};
				break;
			}
			if (part.startsWith(":")) {
				const paramName = part.slice(1);
				if (node.dynamicChild === null) node.dynamicChild = {
					node: createNode(),
					paramName
				};
				else if (node.dynamicChild.paramName !== paramName) onDynamicSegmentConflict?.(node.dynamicChild.paramName, part);
				node = node.dynamicChild.node;
				if (isTerminal) node.route ??= route;
				continue;
			}
			let staticChild = node.staticChildren.get(part);
			if (staticChild === void 0) {
				staticChild = createNode();
				node.staticChildren.set(part, staticChild);
			}
			node = staticChild;
			if (isTerminal) node.route ??= route;
		}
	}
	return root;
}
function matchNode(node, urlParts, index, entries) {
	if (index === urlParts.length) {
		if (node.route !== null) return {
			route: node.route,
			params: buildParams(entries)
		};
		if (node.optionalCatchAllChild !== null) return {
			route: node.optionalCatchAllChild.route,
			params: buildParams(entries)
		};
		return null;
	}
	const segment = urlParts[index];
	const staticChild = node.staticChildren.get(segment);
	if (staticChild !== void 0) return matchNode(staticChild, urlParts, index + 1, entries);
	if (node.dynamicChild !== null) {
		entries.push([node.dynamicChild.paramName, segment]);
		const match = matchNode(node.dynamicChild.node, urlParts, index + 1, entries);
		if (match !== null) return match;
		entries.pop();
	}
	if (node.catchAllChild !== null) {
		const params = buildParams(entries);
		params[node.catchAllChild.paramName] = urlParts.slice(index);
		return {
			route: node.catchAllChild.route,
			params
		};
	}
	if (node.optionalCatchAllChild !== null) {
		const params = buildParams(entries);
		params[node.optionalCatchAllChild.paramName] = urlParts.slice(index);
		return {
			route: node.optionalCatchAllChild.route,
			params
		};
	}
	return null;
}
function matchOptimisticRouteTrie(trie, urlParts) {
	return matchNode(trie, urlParts, 0, []);
}
//#endregion
export { buildOptimisticRouteTrie, matchOptimisticRouteTrie };
