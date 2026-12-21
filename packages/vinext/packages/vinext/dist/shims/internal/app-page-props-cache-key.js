//#region src/shims/internal/app-page-props-cache-key.ts
const USE_CACHE_FUNCTION_SYMBOL = Symbol.for("vinext.useCacheFunction");
const SERVER_REFERENCE_TAG = Symbol.for("react.server.reference");
/**
* Server reference ids of transformed cache functions end in the export name
* the use-cache transform assigns (`secureExportName` in
* plugins/use-cache-callable.ts): `$$vinext_cache_` plus an HMAC-SHA256 hex
* digest. `"use server"` actions keep their own export names.
*/
const USE_CACHE_SERVER_REFERENCE_ID_RE = /#\$\$vinext_cache_[0-9a-f]{64}$/;
/**
* Enumerable page marker, matching Next.js's `$$isPage` prop. It must be an
* ordinary string key: React's createElement drops symbol and non-enumerable
* props before a server component is invoked.
*/
const APP_PAGE_USE_CACHE_MARKER = "$$isPage";
/** Layout marker, matching Next.js's `$$isLayout` prop (create-component-tree.tsx). */
const APP_LAYOUT_USE_CACHE_MARKER = "$$isLayout";
/**
* Whether `fn` is a transformed `"use cache"` function, including a bound
* one. Like Next.js's `isUseCacheFunction`, this survives `.bind()`: React's
* server-reference `bind` copies `$$typeof`/`$$id` to the bound function but
* not vinext's own marker symbol.
*/
function isUseCacheFunctionReference(fn) {
	if (typeof fn !== "function") return false;
	if (Reflect.get(fn, USE_CACHE_FUNCTION_SYMBOL) === true) return true;
	const reference = fn;
	return reference.$$typeof === SERVER_REFERENCE_TAG && typeof reference.$$id === "string" && USE_CACHE_SERVER_REFERENCE_ID_RE.test(reference.$$id);
}
/**
* Add Next.js's `$$isPage` marker when `fn` is a `"use cache"` function
* invoked as a page component or as a page's generateMetadata/generateViewport
* (create-component-tree.tsx, resolve-metadata.ts `createSegmentProps`). The
* cache wrapper reads and removes it, so page semantics follow the invocation
* even when the cached function is defined in (or re-exported from) another
* module, or bound.
*/
function withUseCachePageMarker(fn, props) {
	return isUseCacheFunctionReference(fn) ? {
		...props,
		[APP_PAGE_USE_CACHE_MARKER]: true
	} : props;
}
/** Layout components and their metadata resolvers retain framework params too. */
function withUseCacheLayoutMarker(fn, props) {
	return isUseCacheFunctionReference(fn) ? {
		...props,
		[APP_LAYOUT_USE_CACHE_MARKER]: true
	} : props;
}
/**
* Whether `value` is page props carrying the `$$isPage` marker. Only plain
* objects qualify: the framework always passes a plain props object, and
* reading the marker through a thenable params/searchParams proxy would be
* observed as a param access.
*/
function hasUseCachePageMarker(value) {
	return hasUseCacheSegmentMarker(value, APP_PAGE_USE_CACHE_MARKER);
}
function hasUseCacheLayoutMarker(value) {
	return hasUseCacheSegmentMarker(value, APP_LAYOUT_USE_CACHE_MARKER);
}
/** Remove only this invocation's marker before Flight keys and decodes props. */
function withoutUseCacheSegmentMarker(props, isPage) {
	const marker = isPage ? APP_PAGE_USE_CACHE_MARKER : APP_LAYOUT_USE_CACHE_MARKER;
	if (props[marker] !== true) return props;
	const { [marker]: _marker, ...segmentProps } = props;
	return segmentProps;
}
function hasUseCacheSegmentMarker(value, marker) {
	if (value === null || typeof value !== "object") return false;
	const prototype = Object.getPrototypeOf(value);
	return (prototype === Object.prototype || prototype === null) && value[marker] === true;
}
//#endregion
export { APP_PAGE_USE_CACHE_MARKER, hasUseCacheLayoutMarker, hasUseCachePageMarker, isUseCacheFunctionReference, withUseCacheLayoutMarker, withUseCachePageMarker, withoutUseCacheSegmentMarker };
