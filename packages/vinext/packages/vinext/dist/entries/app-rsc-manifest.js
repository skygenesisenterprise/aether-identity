import { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { computeAppRouteStaticSiblings, convertSegmentsToRouteParts, findSlotPageTreePosition } from "../routing/app-route-graph.js";
import { appRouteHasMainTreeLoadingBoundary, appRouteLayoutStaticParamsGroups } from "../routing/app-router.js";
import { createMetadataRouteEntriesSource } from "../server/metadata-route-build-data.js";
//#region src/entries/app-rsc-manifest.ts
function findRootBoundaryRoute(routes) {
	return routes.find((route) => route.pattern === "/") ?? routes.find((route) => route.layouts.length > 0 && route.layoutTreePositions.length > 0);
}
function hasAppDirectoryLayout(route) {
	return route.layouts.length > 0 && route.layoutTreePositions[0] === 0;
}
/**
* `app/not-found` in an app without `app/layout`. Next.js' /_not-found page
* renders it in a default layout there, rather than any route group's root
* layout.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/webpack/loaders/next-app-loader/index.ts
*/
function appDirectoryNotFoundPath(routes, appNotFoundPath) {
	return routes.some(hasAppDirectoryLayout) ? null : appNotFoundPath ?? null;
}
function rootRouteLayoutPaths(route) {
	if (!route) return [];
	if (route.pattern === "/" && !hasAppDirectoryLayout(route)) return route.layouts;
	const rootPosition = route.layoutTreePositions[0];
	return route.layouts.filter((_, index) => route.layoutTreePositions[index] === rootPosition);
}
function rootRouteBoundaryPath(route, boundaryPaths, fallbackPath) {
	if (!route) return null;
	if (hasAppDirectoryLayout(route)) return boundaryPaths?.[0] ?? null;
	if (route.pattern === "/") return fallbackPath ?? null;
	return boundaryPaths?.[0] ?? fallbackPath ?? null;
}
/**
* The root not-found, forbidden and unauthorized boundaries, which a route
* without its own boundary falls back to. Without `app/layout`, a route group's
* boundaries render only with its own routes, which list them.
*/
function rootBoundaryFiles(routes) {
	if (!routes.some(hasAppDirectoryLayout)) return [];
	const rootRoute = findRootBoundaryRoute(routes);
	return [
		rootRouteBoundaryPath(rootRoute, rootRoute?.notFoundPaths, rootRoute?.notFoundPath),
		rootRouteBoundaryPath(rootRoute, rootRoute?.forbiddenPaths, rootRoute?.forbiddenPath),
		rootRouteBoundaryPath(rootRoute, rootRoute?.unauthorizedPaths, rootRoute?.unauthorizedPath)
	].filter((file) => file !== null);
}
/**
* The files a render without a matched route shows (a route-miss 404, or a
* forbidden or unauthorized boundary): the root layouts and root boundaries.
* Without `app/layout`, that render is only the 404 of `app/not-found`.
*/
function rootBoundaryRouteFiles(routes, appNotFoundPath) {
	if (!routes.some(hasAppDirectoryLayout)) return appNotFoundPath ? [appNotFoundPath] : [];
	return [...rootRouteLayoutPaths(findRootBoundaryRoute(routes)), ...rootBoundaryFiles(routes)];
}
function createImportAllocator(deferEagerImports) {
	const imports = [];
	const importInitializers = [];
	const importMap = /* @__PURE__ */ new Map();
	const lazyMap = /* @__PURE__ */ new Map();
	let importIdx = 0;
	let lazyIdx = 0;
	return {
		importMap,
		imports,
		importInitializers,
		getImportVar(filePath) {
			const existing = importMap.get(filePath);
			if (existing) return existing;
			const varName = `mod_${importIdx++}`;
			const absPath = toSlash(filePath);
			if (deferEagerImports) {
				imports.push(`let ${varName};`);
				importInitializers.push(`${varName} = await import(${JSON.stringify(absPath)});`);
			} else imports.push(`import * as ${varName} from ${JSON.stringify(absPath)};`);
			importMap.set(filePath, varName);
			return varName;
		},
		getLazyLoaderVar(filePath) {
			const existing = lazyMap.get(filePath);
			if (existing) return existing;
			const varName = `load_${lazyIdx++}`;
			const absPath = toSlash(filePath);
			imports.push(`const ${varName} = () => import(${JSON.stringify(absPath)});`);
			lazyMap.set(filePath, varName);
			return varName;
		}
	};
}
function registerRouteModules(routes, imports) {
	for (const route of routes) {
		if (route.pagePath) imports.getLazyLoaderVar(route.pagePath);
		if (route.routePath) imports.getLazyLoaderVar(route.routePath);
		for (const layout of route.layouts) imports.getLazyLoaderVar(layout);
		for (const tmpl of route.templates) imports.getLazyLoaderVar(tmpl);
		if (route.loadingPath) imports.getLazyLoaderVar(route.loadingPath);
		for (const loadingPath of route.loadingPaths ?? []) imports.getLazyLoaderVar(loadingPath);
		if (route.errorPath) imports.getLazyLoaderVar(route.errorPath);
		if (route.layoutErrorPaths) {
			for (const ep of route.layoutErrorPaths) if (ep) imports.getLazyLoaderVar(ep);
		}
		if (route.errorPaths) for (const ep of route.errorPaths) imports.getLazyLoaderVar(ep);
		if (route.notFoundPath) imports.getLazyLoaderVar(route.notFoundPath);
		if (route.notFoundPaths) {
			for (const nfp of route.notFoundPaths) if (nfp) imports.getLazyLoaderVar(nfp);
		}
		if (route.forbiddenPath) imports.getLazyLoaderVar(route.forbiddenPath);
		if (route.forbiddenPaths) {
			for (const fp of route.forbiddenPaths) if (fp) imports.getLazyLoaderVar(fp);
		}
		if (route.unauthorizedPath) imports.getLazyLoaderVar(route.unauthorizedPath);
		if (route.unauthorizedPaths) {
			for (const up of route.unauthorizedPaths) if (up) imports.getLazyLoaderVar(up);
		}
		for (const boundaryPath of [
			...route.segmentNotFoundPaths ?? [],
			...route.segmentForbiddenPaths ?? [],
			...route.segmentUnauthorizedPaths ?? []
		]) imports.getLazyLoaderVar(boundaryPath);
		for (const slot of route.parallelSlots) {
			if (slot.pagePath) imports.getLazyLoaderVar(slot.pagePath);
			if (slot.defaultPath) imports.getLazyLoaderVar(slot.defaultPath);
			if (slot.layoutPath) imports.getLazyLoaderVar(slot.layoutPath);
			for (const layoutPath of slot.configLayoutPaths ?? []) imports.getLazyLoaderVar(layoutPath);
			if (slot.loadingPath) imports.getLazyLoaderVar(slot.loadingPath);
			for (const loadingPath of slot.loadingPaths ?? []) imports.getLazyLoaderVar(loadingPath);
			if (slot.errorPath) imports.getLazyLoaderVar(slot.errorPath);
			for (const errorPath of slot.errorPaths ?? []) imports.getLazyLoaderVar(errorPath);
			if (slot.notFoundPath) imports.getLazyLoaderVar(slot.notFoundPath);
			for (const notFoundPath of slot.notFoundPaths ?? []) imports.getLazyLoaderVar(notFoundPath);
			for (const ir of slot.interceptingRoutes) {
				imports.getLazyLoaderVar(ir.pagePath);
				if (ir.notFoundPath) imports.getLazyLoaderVar(ir.notFoundPath);
				for (const forbiddenPath of ir.forbiddenPaths ?? []) imports.getLazyLoaderVar(forbiddenPath);
				for (const unauthorizedPath of ir.unauthorizedPaths ?? []) imports.getLazyLoaderVar(unauthorizedPath);
				for (const errorPath of ir.errorPaths ?? []) imports.getLazyLoaderVar(errorPath);
				for (const notFoundPath of ir.notFoundPaths ?? []) imports.getLazyLoaderVar(notFoundPath);
				for (const layoutPath of ir.layoutPaths) imports.getLazyLoaderVar(layoutPath);
				for (const loadingPath of ir.loadingPaths ?? []) imports.getLazyLoaderVar(loadingPath);
			}
		}
		for (const ir of route.siblingIntercepts ?? []) {
			imports.getLazyLoaderVar(ir.pagePath);
			if (ir.notFoundPath) imports.getLazyLoaderVar(ir.notFoundPath);
			for (const forbiddenPath of ir.forbiddenPaths ?? []) imports.getLazyLoaderVar(forbiddenPath);
			for (const unauthorizedPath of ir.unauthorizedPaths ?? []) imports.getLazyLoaderVar(unauthorizedPath);
			for (const errorPath of ir.errorPaths ?? []) imports.getLazyLoaderVar(errorPath);
			for (const notFoundPath of ir.notFoundPaths ?? []) imports.getLazyLoaderVar(notFoundPath);
			for (const layoutPath of ir.layoutPaths) imports.getLazyLoaderVar(layoutPath);
			for (const loadingPath of ir.loadingPaths ?? []) imports.getLazyLoaderVar(loadingPath);
		}
	}
}
function moduleArray(length) {
	return `[${Array.from({ length }, () => "null").join(", ")}]`;
}
function lazyLoaderArray(filePaths, imports) {
	return `[${filePaths.map((filePath) => filePath ? imports.getLazyLoaderVar(filePath) : "null").join(", ")}]`;
}
function buildRouteEntries(routes, imports) {
	return routes.map((route) => {
		const staticSiblings = route.isDynamic ? computeAppRouteStaticSiblings(routes, route) : [];
		const layoutLoaders = lazyLoaderArray(route.layouts, imports);
		const templateLoaders = lazyLoaderArray(route.templates, imports);
		const loadingPaths = route.loadingPaths ?? [];
		const notFoundPaths = route.notFoundPaths ?? [];
		const forbiddenPaths = route.forbiddenPaths ?? [];
		const unauthorizedPaths = route.unauthorizedPaths ?? [];
		const notFoundLoaders = lazyLoaderArray(notFoundPaths, imports);
		const loadingLoaders = lazyLoaderArray(loadingPaths, imports);
		const forbiddenLoaders = lazyLoaderArray(forbiddenPaths, imports);
		const unauthorizedLoaders = lazyLoaderArray(unauthorizedPaths, imports);
		const siblingInterceptEntries = (route.siblingIntercepts ?? []).map((ir) => `    {
      id: ${JSON.stringify(ir.id ?? null)},
      convention: ${JSON.stringify(ir.convention)},
      targetPattern: ${JSON.stringify(ir.targetPattern)},
      sourceMatchPattern: ${JSON.stringify(ir.sourceMatchPattern)},
      sourcePageSegments: ${JSON.stringify(ir.sourcePageSegments)},
      slotId: ${JSON.stringify(ir.slotId ?? null)},
      interceptLayouts: ${moduleArray(ir.layoutPaths.length)},
      __loadInterceptLayouts: ${lazyLoaderArray(ir.layoutPaths, imports)},
      interceptLayoutSegments: ${JSON.stringify(ir.layoutSegments ?? [])},
      interceptBranchSegments: ${JSON.stringify(ir.branchSegments ?? [])},
      interceptLoadings: ${moduleArray(ir.loadingPaths?.length ?? 0)},
      __loadInterceptLoadings: ${lazyLoaderArray(ir.loadingPaths ?? [], imports)},
      interceptLoadingTreePositions: ${JSON.stringify(ir.loadingTreePositions ?? [])},
      interceptNotFoundBranchSegments: ${JSON.stringify(ir.notFoundBranchSegments ?? ir.branchSegments ?? [])},
      interceptNotFounds: ${moduleArray(ir.notFoundPaths?.length ?? 0)},
      __loadInterceptNotFounds: ${lazyLoaderArray(ir.notFoundPaths ?? [], imports)},
      interceptNotFoundTreePositions: ${JSON.stringify(ir.notFoundTreePositions ?? [])},
      page: null,
      __pageLoader: ${imports.getLazyLoaderVar(ir.pagePath)},
      notFound: null,
      __loadNotFound: ${ir.notFoundPath ? imports.getLazyLoaderVar(ir.notFoundPath) : "null"},
      notFoundTreePosition: ${ir.notFoundTreePosition ?? "null"},
      interceptForbiddens: ${moduleArray(ir.forbiddenPaths?.length ?? 0)},
      __loadInterceptForbiddens: ${lazyLoaderArray(ir.forbiddenPaths ?? [], imports)},
      interceptForbiddenTreePositions: ${JSON.stringify(ir.forbiddenTreePositions ?? [])},
      interceptUnauthorizeds: ${moduleArray(ir.unauthorizedPaths?.length ?? 0)},
      __loadInterceptUnauthorizeds: ${lazyLoaderArray(ir.unauthorizedPaths ?? [], imports)},
      interceptUnauthorizedTreePositions: ${JSON.stringify(ir.unauthorizedTreePositions ?? [])},
      interceptErrors: ${moduleArray(ir.errorPaths?.length ?? 0)},
      __loadInterceptErrors: ${lazyLoaderArray(ir.errorPaths ?? [], imports)},
      interceptErrorTreePositions: ${JSON.stringify(ir.errorTreePositions ?? [])},
      params: ${JSON.stringify(ir.params)},
    }`);
		const slotEntries = route.parallelSlots.map((slot) => {
			const interceptEntries = slot.interceptingRoutes.map((ir) => `        {
          convention: ${JSON.stringify(ir.convention)},
          targetPattern: ${JSON.stringify(ir.targetPattern)},
          sourceMatchPattern: ${JSON.stringify(ir.sourceMatchPattern)},
          sourcePageSegments: ${JSON.stringify(ir.sourcePageSegments)},
          interceptLayouts: ${moduleArray(ir.layoutPaths.length)},
          __loadInterceptLayouts: ${lazyLoaderArray(ir.layoutPaths, imports)},
          interceptLayoutSegments: ${JSON.stringify(ir.layoutSegments ?? [])},
          interceptBranchSegments: ${JSON.stringify(ir.branchSegments ?? [])},
          interceptLoadings: ${moduleArray(ir.loadingPaths?.length ?? 0)},
          __loadInterceptLoadings: ${lazyLoaderArray(ir.loadingPaths ?? [], imports)},
          interceptLoadingTreePositions: ${JSON.stringify(ir.loadingTreePositions ?? [])},
          interceptNotFoundBranchSegments: ${JSON.stringify(ir.notFoundBranchSegments ?? ir.branchSegments ?? [])},
          interceptNotFounds: ${moduleArray(ir.notFoundPaths?.length ?? 0)},
          __loadInterceptNotFounds: ${lazyLoaderArray(ir.notFoundPaths ?? [], imports)},
          interceptNotFoundTreePositions: ${JSON.stringify(ir.notFoundTreePositions ?? [])},
          page: null,
          __pageLoader: ${imports.getLazyLoaderVar(ir.pagePath)},
          notFound: null,
          __loadNotFound: ${ir.notFoundPath ? imports.getLazyLoaderVar(ir.notFoundPath) : "null"},
          notFoundTreePosition: ${ir.notFoundTreePosition ?? "null"},
          interceptForbiddens: ${moduleArray(ir.forbiddenPaths?.length ?? 0)},
          __loadInterceptForbiddens: ${lazyLoaderArray(ir.forbiddenPaths ?? [], imports)},
          interceptForbiddenTreePositions: ${JSON.stringify(ir.forbiddenTreePositions ?? [])},
          interceptUnauthorizeds: ${moduleArray(ir.unauthorizedPaths?.length ?? 0)},
          __loadInterceptUnauthorizeds: ${lazyLoaderArray(ir.unauthorizedPaths ?? [], imports)},
          interceptUnauthorizedTreePositions: ${JSON.stringify(ir.unauthorizedTreePositions ?? [])},
          interceptErrors: ${moduleArray(ir.errorPaths?.length ?? 0)},
          __loadInterceptErrors: ${lazyLoaderArray(ir.errorPaths ?? [], imports)},
          interceptErrorTreePositions: ${JSON.stringify(ir.errorTreePositions ?? [])},
          params: ${JSON.stringify(ir.params)},
        }`);
			return `      ${JSON.stringify(slot.key)}: {
        id: ${JSON.stringify(slot.id ?? null)},
        name: ${JSON.stringify(slot.name)},
        ownerTreePosition: ${slot.ownerTreePosition ?? "null"},
        page: null,
        __loadPage: ${slot.pagePath ? imports.getLazyLoaderVar(slot.pagePath) : "null"},
        default: null,
        __loadDefault: ${slot.defaultPath ? imports.getLazyLoaderVar(slot.defaultPath) : "null"},
        layout: null,
        __loadLayout: ${slot.layoutPath ? imports.getLazyLoaderVar(slot.layoutPath) : "null"},
        configLayouts: ${moduleArray(slot.configLayoutPaths?.length ?? 0)},
        __loadConfigLayouts: ${lazyLoaderArray(slot.configLayoutPaths ?? [], imports)},
        configLayoutTreePositions: ${JSON.stringify(slot.configLayoutTreePositions ?? [])},
        pageTreePosition: ${findSlotPageTreePosition(slot) ?? "null"},
        loading: null,
        __loadLoading: ${slot.loadingPath ? imports.getLazyLoaderVar(slot.loadingPath) : "null"},
        loadings: ${moduleArray(slot.loadingPaths?.length ?? 0)},
        __loadLoadings: ${lazyLoaderArray(slot.loadingPaths ?? [], imports)},
        loadingTreePositions: ${JSON.stringify(slot.loadingTreePositions ?? [])},
        error: null,
        __loadError: ${slot.errorPath ? imports.getLazyLoaderVar(slot.errorPath) : "null"},
        errors: ${moduleArray(slot.errorPaths?.length ?? 0)},
        __loadErrors: ${lazyLoaderArray(slot.errorPaths ?? [], imports)},
        errorTreePositions: ${JSON.stringify(slot.errorTreePositions ?? [])},
        notFound: null,
        __loadNotFound: ${slot.notFoundPath ? imports.getLazyLoaderVar(slot.notFoundPath) : "null"},
        notFoundTreePosition: ${slot.notFoundTreePosition ?? "null"},
        notFounds: ${moduleArray(slot.notFoundPaths?.length ?? 0)},
        __loadNotFounds: ${lazyLoaderArray(slot.notFoundPaths ?? [], imports)},
        notFoundTreePositions: ${JSON.stringify(slot.notFoundTreePositions ?? [])},
        layoutIndex: ${slot.layoutIndex},
        routeSegments: ${JSON.stringify(slot.routeSegments)},
        slotPatternParts: ${slot.slotPatternParts ? JSON.stringify(slot.slotPatternParts) : "null"},
        slotParamNames: ${slot.slotParamNames ? JSON.stringify(slot.slotParamNames) : "null"},
        intercepts: [
${interceptEntries.join(",\n")}
        ],
      }`;
		});
		const layoutErrorPaths = route.layoutErrorPaths ?? [];
		const segmentNotFoundPaths = route.segmentNotFoundPaths ?? [];
		const segmentForbiddenPaths = route.segmentForbiddenPaths ?? [];
		const segmentUnauthorizedPaths = route.segmentUnauthorizedPaths ?? [];
		const errorPaths = route.errorPaths ?? [];
		const layoutErrorLoaders = lazyLoaderArray(layoutErrorPaths, imports);
		const errorLoaders = lazyLoaderArray(errorPaths, imports);
		const loadPageField = route.pagePath ? imports.getLazyLoaderVar(route.pagePath) : "null";
		const loadRouteHandlerField = route.routePath ? imports.getLazyLoaderVar(route.routePath) : "null";
		return `  {
    canUseCanonicalLoadingShell: ${appRouteHasMainTreeLoadingBoundary(route)},
    ids: ${JSON.stringify(route.ids ?? null)},
    pattern: ${JSON.stringify(route.pattern)},
    patternParts: ${JSON.stringify(route.patternParts)},
    isDynamic: ${route.isDynamic},
    params: ${JSON.stringify(route.params)},
    staticSiblings: ${JSON.stringify(staticSiblings)},
    rootParamNames: ${JSON.stringify(route.rootParamNames ?? [])},
    page: null,
    __loadPage: ${loadPageField},
    routeHandler: null,
    __loadRouteHandler: ${loadRouteHandlerField},
    layouts: ${moduleArray(route.layouts.length)},
    __loadLayouts: ${layoutLoaders},
    routeSegments: ${JSON.stringify(route.routeSegments)},
    childrenRouteSegments: ${JSON.stringify(route.childrenRouteSegments ?? null)},
    templateTreePositions: ${JSON.stringify(route.templateTreePositions)},
    layoutTreePositions: ${JSON.stringify(route.layoutTreePositions)},
    templates: ${moduleArray(route.templates.length)},
    __loadTemplates: ${templateLoaders},
    loadings: ${moduleArray(loadingPaths.length)},
    __loadLoadings: ${loadingLoaders},
    loadingTreePositions: ${JSON.stringify(route.loadingTreePositions ?? null)},
    errors: ${moduleArray(layoutErrorPaths.length)},
    __loadErrors: ${layoutErrorLoaders},
    errorPaths: ${moduleArray(errorPaths.length)},
    __loadErrorPaths: ${errorLoaders},
    errorTreePositions: ${JSON.stringify(route.errorTreePositions ?? null)},
    slots: {
${slotEntries.join(",\n")}
    },
    childrenSlot: ${JSON.stringify(route.childrenSlot ?? null)},
    siblingIntercepts: [
${siblingInterceptEntries.join(",\n")}
    ],
    loading: null,
    __loadLoading: ${route.loadingPath ? imports.getLazyLoaderVar(route.loadingPath) : "null"},
    error: null,
    __loadError: ${route.errorPath ? imports.getLazyLoaderVar(route.errorPath) : "null"},
    notFound: null,
    __loadNotFound: ${route.notFoundPath ? imports.getLazyLoaderVar(route.notFoundPath) : "null"},
    notFoundTreePosition: ${route.notFoundTreePosition ?? "null"},
    notFounds: ${moduleArray(notFoundPaths.length)},
    __loadNotFounds: ${notFoundLoaders},
    forbidden: null,
    __loadForbidden: ${route.forbiddenPath ? imports.getLazyLoaderVar(route.forbiddenPath) : "null"},
    forbiddenTreePosition: ${route.forbiddenTreePosition ?? "null"},
    forbiddens: ${moduleArray(forbiddenPaths.length)},
    __loadForbiddens: ${forbiddenLoaders},
    unauthorized: null,
    __loadUnauthorized: ${route.unauthorizedPath ? imports.getLazyLoaderVar(route.unauthorizedPath) : "null"},
    unauthorizedTreePosition: ${route.unauthorizedTreePosition ?? "null"},
    unauthorizeds: ${moduleArray(unauthorizedPaths.length)},
    __loadUnauthorizeds: ${unauthorizedLoaders},
    segmentNotFounds: ${moduleArray(segmentNotFoundPaths.length)},
    __loadSegmentNotFounds: ${lazyLoaderArray(segmentNotFoundPaths, imports)},
    segmentNotFoundTreePositions: ${JSON.stringify(route.segmentNotFoundTreePositions ?? [])},
    segmentForbiddens: ${moduleArray(segmentForbiddenPaths.length)},
    __loadSegmentForbiddens: ${lazyLoaderArray(segmentForbiddenPaths, imports)},
    segmentForbiddenTreePositions: ${JSON.stringify(route.segmentForbiddenTreePositions ?? [])},
    segmentUnauthorizeds: ${moduleArray(segmentUnauthorizedPaths.length)},
    __loadSegmentUnauthorizeds: ${lazyLoaderArray(segmentUnauthorizedPaths, imports)},
    segmentUnauthorizedTreePositions: ${JSON.stringify(route.segmentUnauthorizedTreePositions ?? [])},
  }`;
	});
}
function createRoutePatternPrefix(routeSegments, treePosition) {
	const limit = Math.min(treePosition, routeSegments.length);
	const converted = convertSegmentsToRouteParts(routeSegments.slice(0, limit));
	if (!converted) return null;
	return {
		pattern: converted.urlSegments.length === 0 ? "/" : `/${converted.urlSegments.join("/")}`,
		paramNames: converted.params
	};
}
function appendStaticParamSource(sourcesByPattern, pattern, sourceVar) {
	if (!pattern || pattern === "/" || !pattern.includes(":")) return;
	const sources = sourcesByPattern.get(pattern) ?? [];
	if (!sources.includes(sourceVar)) sources.push(sourceVar);
	sourcesByPattern.set(pattern, sources);
}
function buildRootParamNamesByPattern(routes) {
	const namesByPattern = /* @__PURE__ */ new Map();
	function append(pattern, rootParamNames, paramNames) {
		if (!pattern || pattern === "/" || !pattern.includes(":")) return;
		const patternParams = new Set(paramNames);
		const names = (rootParamNames ?? []).filter((name) => patternParams.has(name));
		if (names.length === 0) return;
		const existing = namesByPattern.get(pattern) ?? [];
		for (const name of names) if (!existing.includes(name)) existing.push(name);
		namesByPattern.set(pattern, existing);
	}
	for (const route of routes) {
		if (!route.isDynamic) continue;
		append(route.pattern, route.rootParamNames, route.params);
		for (const treePosition of route.layoutTreePositions) {
			const prefix = createRoutePatternPrefix(route.routeSegments, treePosition);
			append(prefix?.pattern ?? null, route.rootParamNames, prefix?.paramNames ?? []);
		}
	}
	return namesByPattern;
}
function buildGenerateStaticParamsEntries(routes, imports, namesByPattern) {
	const sourcesByPattern = /* @__PURE__ */ new Map();
	const layoutGroupsByKey = /* @__PURE__ */ new Map();
	const layoutSource = (layoutPath) => `{ load: ${imports.getLazyLoaderVar(layoutPath)} }`;
	for (const route of routes) {
		if (!route.isDynamic) continue;
		const layoutGroups = appRouteLayoutStaticParamsGroups(route);
		for (const group of layoutGroups) {
			if (group.pattern === route.pattern) appendStaticParamSource(sourcesByPattern, route.pattern, layoutSource(group.layoutPath));
			if (layoutGroupsByKey.has(group.key)) continue;
			layoutGroupsByKey.set(group.key, {
				pattern: group.pattern,
				sources: [layoutSource(group.layoutPath)]
			});
		}
		if (route.pagePath) appendStaticParamSource(sourcesByPattern, route.pattern, `{ load: ${imports.getLazyLoaderVar(route.pagePath)} }`);
		if (!route.pagePath && route.routePath) appendStaticParamSource(sourcesByPattern, route.pattern, `{ load: ${imports.getLazyLoaderVar(route.routePath)} }`);
	}
	const entry = (key, pattern, sources) => {
		const rootParamNames = namesByPattern.get(pattern) ?? [];
		return `  ${JSON.stringify(key)}: __createAppPrerenderStaticParamsResolver([${sources.join(", ")}], ${JSON.stringify(rootParamNames)}),`;
	};
	return [...Array.from(sourcesByPattern, ([pattern, sources]) => entry(pattern, pattern, sources)), ...Array.from(layoutGroupsByKey, ([key, group]) => entry(key, group.pattern, group.sources))];
}
function buildRootParamNameEntries(namesByPattern) {
	return Array.from(namesByPattern.entries()).map(([pattern, names]) => `  ${JSON.stringify(pattern)}: ${JSON.stringify(names)},`);
}
function buildAppRscManifestCode(options) {
	const imports = createImportAllocator(options.deferEagerImports === true);
	const metadataRoutes = options.metadataRoutes ?? [];
	registerRouteModules(options.routes, imports);
	const routeEntries = buildRouteEntries(options.routes, imports);
	const rootRoute = findRootBoundaryRoute(options.routes);
	const rootNotFoundPath = rootRouteBoundaryPath(rootRoute, rootRoute?.notFoundPaths, rootRoute?.notFoundPath);
	const rootForbiddenPath = rootRouteBoundaryPath(rootRoute, rootRoute?.forbiddenPaths, rootRoute?.forbiddenPath);
	const rootUnauthorizedPath = rootRouteBoundaryPath(rootRoute, rootRoute?.unauthorizedPaths, rootRoute?.unauthorizedPath);
	const rootNotFoundVar = rootNotFoundPath ? imports.getImportVar(rootNotFoundPath) : null;
	const rootForbiddenVar = rootForbiddenPath ? imports.getImportVar(rootForbiddenPath) : null;
	const rootUnauthorizedVar = rootUnauthorizedPath ? imports.getImportVar(rootUnauthorizedPath) : null;
	const rootLayoutVars = rootRouteLayoutPaths(rootRoute).map((layoutPath) => imports.getImportVar(layoutPath));
	const hasAppRootLayout = options.routes.some(hasAppDirectoryLayout);
	const appNotFoundPath = appDirectoryNotFoundPath(options.routes, options.appNotFoundPath);
	const appNotFoundVar = appNotFoundPath ? imports.getImportVar(appNotFoundPath) : null;
	const globalErrorVar = options.globalErrorPath ? imports.getImportVar(options.globalErrorPath) : null;
	const globalNotFoundImportSpecifier = options.globalNotFoundPath ? JSON.stringify(toSlash(options.globalNotFoundPath)) : null;
	const dynamicMetadataRoutes = metadataRoutes.filter((r) => r.isDynamic);
	for (const route of dynamicMetadataRoutes) imports.getImportVar(route.filePath);
	const namesByPattern = buildRootParamNamesByPattern(options.routes);
	return {
		imports: imports.imports,
		importInitializers: imports.importInitializers,
		routeEntries,
		metaRouteEntries: createMetadataRouteEntriesSource(metadataRoutes, imports.importMap),
		generateStaticParamsEntries: buildGenerateStaticParamsEntries(options.routes, imports, namesByPattern),
		rootParamNameEntries: buildRootParamNameEntries(namesByPattern),
		rootNotFoundVar,
		rootForbiddenVar,
		rootUnauthorizedVar,
		rootLayoutVars,
		hasAppRootLayout,
		appNotFoundVar,
		globalErrorVar,
		globalNotFoundImportSpecifier
	};
}
//#endregion
export { appDirectoryNotFoundPath, buildAppRscManifestCode, rootBoundaryFiles, rootBoundaryRouteFiles };
