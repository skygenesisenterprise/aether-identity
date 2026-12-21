import { markDynamicUsage, markRenderRequestApiUsage, throwIfInsideCacheScope, throwIfStaticGenerationAccessError } from "../shims/internal/headers-state.js";
import { searchParamsToRecord } from "../utils/query.js";
import { makeThenableParams } from "../shims/thenable-params.js";
//#region src/server/app-page-search-params-observation.ts
function markAppPageSearchParamsAccess() {
	throwIfStaticGenerationAccessError();
	throwIfInsideCacheScope("searchParams");
	markDynamicUsage();
	markRenderRequestApiUsage("searchParams");
}
function createAppPageSearchParamsObserver() {
	return {
		observeParamAccess() {
			markAppPageSearchParamsAccess();
		},
		observeThenRead: throwIfStaticGenerationAccessError
	};
}
/**
* The observer a route's head hands generateMetadata() and generateViewport()
* for `searchParams`, or none when a read doesn't count (`force-static`).
*/
function createAppPageMetadataSearchParamsObserver(observe) {
	return observe ? createAppPageSearchParamsObserver() : void 0;
}
function makeObservedAppPageSearchParamsThenable(pageSearchParams) {
	return makeThenableParams(pageSearchParams, createAppPageSearchParamsObserver());
}
/**
* The `searchParams` a client page receives during SSR (see
* `shims/client-page-root.tsx`). Its RSC payload carries no query, so this is
* the only place a client page can read it on the server, and a read counts
* like a server page's: the render is dynamic and won't be stored.
*
* `force-static` renders read an empty query, which isn't a read, and PPR
* fallback shells keep their untracked query, so neither is observed.
*/
function makeClientPageSsrSearchParamsThenable(searchParams, options) {
	return makeClientPageSsrSearchParamsThenableFromRecord(searchParamsToRecord(searchParams), options);
}
/**
* The client page `searchParams` of one SSR render, one promise per page,
* keyed by the page's props object as the browser keys its own. React writes
* `status` and `value` onto a promise it tracks, so a promise shared across
* pages would show one page's `use()` to a sibling in SSR only.
*
* The cache lives in this render's navigation context and is dropped with it.
*/
function createClientPageSsrSearchParamsSource(searchParams, options) {
	const pageSearchParams = searchParamsToRecord(searchParams);
	const byPage = /* @__PURE__ */ new WeakMap();
	return (pageProps) => {
		let thenable = byPage.get(pageProps);
		if (!thenable) {
			thenable = makeClientPageSsrSearchParamsThenableFromRecord(pageSearchParams, options);
			byPage.set(pageProps, thenable);
		}
		return thenable;
	};
}
function makeClientPageSsrSearchParamsThenableFromRecord(pageSearchParams, options) {
	return options.isForceStatic !== true && options.isPprFallbackShell !== true ? makeObservedAppPageSearchParamsThenable(pageSearchParams) : makeThenableParams(pageSearchParams);
}
//#endregion
export { createAppPageMetadataSearchParamsObserver, createClientPageSsrSearchParamsSource, makeClientPageSsrSearchParamsThenable, makeObservedAppPageSearchParamsThenable };
