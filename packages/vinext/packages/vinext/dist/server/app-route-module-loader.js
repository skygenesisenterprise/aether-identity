import { runOutsideRequestScopes } from "../shims/internal/als-registry.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
//#region src/server/app-route-module-loader.ts
/**
* Lazy route-module hydration for the App Router RSC entry.
*
* The generated route table (see `entries/app-rsc-manifest.ts`) emits page and
* route-handler modules as lazy `() => import()` thunks instead of eager
* `import * as mod_N` namespaces. This keeps those modules out of the RSC
* entry's top-level evaluation, so an app with many routes — or routes with
* expensive module-level initialization — does not pay to evaluate every route
* module at Worker startup. Only the module(s) for the matched route are
* evaluated, on demand.
*
* `ensureAppRouteModulesLoaded` resolves a route's lazy thunks and populates
* the synchronous module fields that the rest of the request pipeline reads
* directly (`page`, `routeHandler`, layouts, templates, boundaries, and
* parallel-slot modules). It is:
*
*  - idempotent: once a route is loaded it returns immediately;
*  - dedup'd: concurrent calls for the same route share one in-flight promise,
*    so a burst of requests to the same route triggers a single import.
*
* Callers must `await` it before any synchronous read of route modules
* (segment config, fetch-cache mode, runtime resolution, dispatch branch,
* element building, etc.).
*
* Every thunk is invoked via `runOutsideRequestScopes`. Hydration runs inside
* the matched request's scopes, and a dynamic `import()` propagates
* AsyncLocalStorage into the imported module's top-level evaluation — so
* without that guard, module-scope `headers()`/`cookies()`/`after()` would bind
* to whichever request happened to be first. Since a module evaluates once per
* isolate and its namespace is cached here, that first request's data would
* then be served to every later one. Matching Next.js, which loads components
* before entering the request store, module scope simply sees no request.
*/
function pushFieldLoad(loads, target, field, loader) {
	if (!loader || target[field] != null) return;
	loads.push(runOutsideRequestScopes(loader).then((module) => {
		target[field] = module;
	}));
}
function pushArrayLoads(loads, target, loaders) {
	if (!target || !loaders) return;
	const slots = target;
	for (const [index, loader] of loaders.entries()) {
		if (index >= slots.length || !loader || slots[index] != null) continue;
		loads.push(runOutsideRequestScopes(loader).then((module) => {
			slots[index] = module;
		}));
	}
}
/**
* Hydrate one lazily-imported intercept module onto the intercept, dedup'd
* through `__loadState` so concurrent navigations share a single import.
*
* The intercept's page and not-found modules were loaded inline at their call
* sites, which meant they missed the isolation every other route module gets.
* They are user modules cached for the isolate's lifetime just like the rest,
* so they belong on this path.
*/
async function hydrateInterceptModule(intercept, loader, field, loadingField) {
	const loadState = intercept.__loadState;
	const cached = loadState?.[field];
	if (cached != null) intercept[field] = cached;
	if (!loader || intercept[field] != null) return;
	const loading = loadState?.[loadingField] ?? shareIsolatePromise(runOutsideRequestScopes(loader).then((module) => {
		intercept[field] = module;
		if (loadState) {
			loadState[field] = module;
			loadState[loadingField] = null;
		}
		return module;
	}).catch((error) => {
		if (loadState) loadState[loadingField] = null;
		throw error;
	}));
	if (loadState) loadState[loadingField] = loading;
	intercept[field] = await loading;
}
/** Hydrate an intercepting route's page module onto `intercept.page`. */
function loadAppInterceptPage(intercept) {
	return hydrateInterceptModule(intercept, intercept.__pageLoader, "page", "pageLoading");
}
/** Hydrate an intercepting route's not-found boundary onto `intercept.notFound`. */
function loadAppInterceptNotFound(intercept) {
	return hydrateInterceptModule(intercept, intercept.__loadNotFound, "notFound", "notFoundLoading");
}
function loadAppInterceptLayouts(intercept) {
	const loadState = intercept.__loadState;
	if (loadState?.interceptLayoutsLoading) return loadState.interceptLayoutsLoading;
	const loads = [];
	pushArrayLoads(loads, intercept.interceptLayouts, intercept.__loadInterceptLayouts);
	pushArrayLoads(loads, intercept.interceptLoadings, intercept.__loadInterceptLoadings);
	pushArrayLoads(loads, intercept.interceptNotFounds, intercept.__loadInterceptNotFounds);
	pushArrayLoads(loads, intercept.interceptForbiddens, intercept.__loadInterceptForbiddens);
	pushArrayLoads(loads, intercept.interceptUnauthorizeds, intercept.__loadInterceptUnauthorizeds);
	pushArrayLoads(loads, intercept.interceptErrors, intercept.__loadInterceptErrors);
	if (loads.length === 0) return Promise.resolve(intercept.interceptLayouts ?? []);
	const loading = shareIsolatePromise(Promise.all(loads).then(() => {
		if (loadState) loadState.interceptLayoutsLoading = null;
		return intercept.interceptLayouts ?? [];
	}).catch((error) => {
		if (loadState) loadState.interceptLayoutsLoading = null;
		throw error;
	}));
	if (loadState) loadState.interceptLayoutsLoading = loading;
	return loading;
}
/**
* Resolve a route's lazy modules and assign them onto the route's synchronous
* module fields. Returns the same route reference (synchronously when already
* loaded, otherwise after the in-flight import resolves). Safe to call on
* `null`/`undefined` routes and on eager routes that have no lazy thunks.
*/
function ensureAppRouteModulesLoaded(route) {
	if (!route || route.__loaded) return route;
	if (route.__loading) return route.__loading;
	const loadPage = route.__loadPage;
	const loadRouteHandler = route.__loadRouteHandler;
	const loads = [];
	pushFieldLoad(loads, route, "page", loadPage);
	pushFieldLoad(loads, route, "routeHandler", loadRouteHandler);
	pushFieldLoad(loads, route, "loading", route.__loadLoading);
	pushFieldLoad(loads, route, "error", route.__loadError);
	pushFieldLoad(loads, route, "notFound", route.__loadNotFound);
	pushFieldLoad(loads, route, "forbidden", route.__loadForbidden);
	pushFieldLoad(loads, route, "unauthorized", route.__loadUnauthorized);
	pushArrayLoads(loads, route.layouts, route.__loadLayouts);
	pushArrayLoads(loads, route.templates, route.__loadTemplates);
	pushArrayLoads(loads, route.loadings, route.__loadLoadings);
	pushArrayLoads(loads, route.errors, route.__loadErrors);
	pushArrayLoads(loads, route.errorPaths, route.__loadErrorPaths);
	pushArrayLoads(loads, route.notFounds, route.__loadNotFounds);
	pushArrayLoads(loads, route.forbiddens, route.__loadForbiddens);
	pushArrayLoads(loads, route.unauthorizeds, route.__loadUnauthorizeds);
	pushArrayLoads(loads, route.segmentNotFounds, route.__loadSegmentNotFounds);
	pushArrayLoads(loads, route.segmentForbiddens, route.__loadSegmentForbiddens);
	pushArrayLoads(loads, route.segmentUnauthorizeds, route.__loadSegmentUnauthorizeds);
	for (const slot of Object.values(route.slots ?? {})) {
		pushFieldLoad(loads, slot, "page", slot.__loadPage);
		pushFieldLoad(loads, slot, "default", slot.__loadDefault);
		pushFieldLoad(loads, slot, "layout", slot.__loadLayout);
		pushArrayLoads(loads, slot.configLayouts, slot.__loadConfigLayouts);
		pushFieldLoad(loads, slot, "loading", slot.__loadLoading);
		pushArrayLoads(loads, slot.loadings, slot.__loadLoadings);
		pushFieldLoad(loads, slot, "error", slot.__loadError);
		pushArrayLoads(loads, slot.errors, slot.__loadErrors);
		pushFieldLoad(loads, slot, "notFound", slot.__loadNotFound);
		pushArrayLoads(loads, slot.notFounds, slot.__loadNotFounds);
	}
	if (loads.length === 0) {
		route.__loaded = true;
		return route;
	}
	const loading = shareIsolatePromise(Promise.all(loads).then(() => {
		route.__loaded = true;
		route.__loading = null;
		return route;
	}).catch((error) => {
		route.__loading = null;
		throw error;
	}));
	route.__loading = loading;
	return loading;
}
//#endregion
export { ensureAppRouteModulesLoaded, loadAppInterceptLayouts, loadAppInterceptNotFound, loadAppInterceptPage };
