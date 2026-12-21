//#region src/shims/internal/app-page-props-cache-key.d.ts
/**
 * Enumerable page marker, matching Next.js's `$$isPage` prop. It must be an
 * ordinary string key: React's createElement drops symbol and non-enumerable
 * props before a server component is invoked.
 */
export declare const APP_PAGE_USE_CACHE_MARKER = "$$isPage";
/**
 * Whether `fn` is a transformed `"use cache"` function, including a bound
 * one. Like Next.js's `isUseCacheFunction`, this survives `.bind()`: React's
 * server-reference `bind` copies `$$typeof`/`$$id` to the bound function but
 * not vinext's own marker symbol.
 */
export declare function isUseCacheFunctionReference(fn: unknown): boolean;
/**
 * Add Next.js's `$$isPage` marker when `fn` is a `"use cache"` function
 * invoked as a page component or as a page's generateMetadata/generateViewport
 * (create-component-tree.tsx, resolve-metadata.ts `createSegmentProps`). The
 * cache wrapper reads and removes it, so page semantics follow the invocation
 * even when the cached function is defined in (or re-exported from) another
 * module, or bound.
 */
export declare function withUseCachePageMarker<T extends Record<string, unknown>>(fn: unknown, props: T): T;
/** Layout components and their metadata resolvers retain framework params too. */
export declare function withUseCacheLayoutMarker<T extends Record<string, unknown>>(fn: unknown, props: T): T;
/**
 * Whether `value` is page props carrying the `$$isPage` marker. Only plain
 * objects qualify: the framework always passes a plain props object, and
 * reading the marker through a thenable params/searchParams proxy would be
 * observed as a param access.
 */
export declare function hasUseCachePageMarker(value: unknown): value is Record<string, unknown>;
export declare function hasUseCacheLayoutMarker(value: unknown): value is Record<string, unknown>;
/** Remove only this invocation's marker before Flight keys and decodes props. */
export declare function withoutUseCacheSegmentMarker(props: Record<string, unknown>, isPage: boolean): Record<string, unknown>;
//#endregion