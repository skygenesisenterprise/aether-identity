import { RSC_FORM_STATE_GLOBAL } from "../client/browser-globals.js";
//#region src/server/app-browser-hydration.ts
function consumeInitialFormState(global) {
	const formState = global["__VINEXT_RSC_FORM_STATE__"] ?? null;
	delete global[RSC_FORM_STATE_GLOBAL];
	return formState;
}
function createVinextHydrateRootOptions(options) {
	const hydrateOptions = {
		formState: options.formState,
		...options.onRecoverableError ? { onRecoverableError: options.onRecoverableError } : {},
		onUncaughtError: options.onUncaughtError
	};
	if (options.onCaughtError) return {
		...hydrateOptions,
		onCaughtError: options.onCaughtError
	};
	return hydrateOptions;
}
function hydrateRootInTransition(options) {
	let root;
	options.startTransition(() => {
		root = options.hydrateRoot(options.container, options.children, options.options);
	});
	if (root === void 0) throw new Error("[vinext] React.startTransition did not synchronously start hydration");
	return root;
}
/**
* The pathname and query to hydrate with when the initial Flight payload is
* fetched instead of embedded, matching what SSR rendered: the query the
* server rendered (`X-Vinext-Rendered-Path-And-Search`), which a rewrite may
* have changed, under the public pathname `usePathname()` exposes. The
* header's path is the rewrite target, so it is never the pathname.
*/
function resolveFetchedHydrationLocation(renderedPathAndSearch, location) {
	return {
		pathname: location.pathname,
		search: renderedPathAndSearch === null ? location.search : new URL(renderedPathAndSearch, location.origin).search
	};
}
//#endregion
export { consumeInitialFormState, createVinextHydrateRootOptions, hydrateRootInTransition, resolveFetchedHydrationLocation };
