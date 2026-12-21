"use client";
import { searchParamsToRecord } from "../utils/query.js";
import { getNavigationContext } from "./navigation-context-state.js";
import { getClientNavigationRenderContext, useSearchParams } from "./navigation.js";
import { isOwnPropertyCheck, isWellKnownProperty } from "./internal/thenable-well-known-properties.js";
import "./navigation-server.js";
import { RenderedSearchContext } from "./slot.js";
import { createElement, use, useMemo } from "react";
//#region src/shims/client-page-root.tsx
/**
* Wrapper for a "use client" App Router page, like Next.js's `ClientPageRoot`
* (client/components/client-page.tsx).
*
* The server never sends a client page's `searchParams` through Flight. Flight
* calls `then` on every promise prop while serializing it, so the page would
* always count as reading the query, and the RSC payload would carry it. This
* wrapper builds the prop where the page renders instead:
*
* - SSR: a promise per page from the navigation context (`app-ssr-entry.ts`),
*   keyed by the page's props object like the browser's, so React's
*   bookkeeping from one page's `use()` never shows on a sibling's. Reading
*   it marks the render dynamic, so a render that uses the query is never
*   stored, and a page that never reads it stays cacheable.
* - Browser: the query the server rendered this page with, captured when the
*   page's server output first renders. Next.js reads it from the page's own
*   segment payload, so a rewritten query survives, and a page that stays
*   mounted (an intercepted modal's background, a kept parallel slot) keeps
*   its query when the URL changes. The router tags each payload's elements
*   with the query they were rendered with (`RenderedSearchContext`), so a
*   kept page that first renders under a later navigation (still streaming,
*   or refreshed from its own URL) reads its own response's query.
* - Browser, with Cache Components: the query `useSearchParams()` returns, as
*   Next.js reads it from `SearchParamsContext` in that mode. That is the
*   public URL's query rather than a rewritten one, and a kept page follows
*   the URL.
*
* `emptySearchParams` pages (`dynamic = "force-static"`, static export) always
* get an empty, untracked query, as the server renders them.
*
* This module runs in the browser, so it must not import server-only modules.
*/
const isServer = typeof window === "undefined";
function isCacheComponentsEnabled() {
	return String(process.env.__NEXT_CACHE_COMPONENTS) === "true";
}
/**
* Build an untracked `searchParams` promise, like Next.js 15's browser
* `makeUntrackedExoticSearchParams`: a settled promise whose query keys are
* also readable synchronously, except names Promise and React rely on.
*
* It matches the SSR thenable (`makeThenableParams`) wherever a page could
* tell them apart during hydration, so it is a proxy in the same way: the
* query keys are virtual, and the promise's methods run on the promise
* itself. As real own properties, a `constructor` key would replace the
* promise's species, and `await` would throw.
*/
function createClientPageSearchParams(searchParams) {
	const record = { ...searchParamsToRecord(searchParams) };
	const promise = Promise.resolve(record);
	const isQueryKey = (prop) => typeof prop === "string" && !isWellKnownProperty(prop) && Object.hasOwn(record, prop);
	return new Proxy(promise, {
		get(target, prop, receiver) {
			if (isQueryKey(prop)) return record[prop];
			const value = Reflect.get(target, prop);
			if (typeof value !== "function") return value;
			return value.bind(isOwnPropertyCheck(prop) ? receiver : target);
		},
		getOwnPropertyDescriptor(target, prop) {
			return isQueryKey(prop) ? {
				configurable: true,
				enumerable: true,
				value: record[prop],
				writable: true
			} : Reflect.getOwnPropertyDescriptor(target, prop);
		},
		has(target, prop) {
			return isQueryKey(prop) || Reflect.has(target, prop);
		},
		ownKeys() {
			return Object.keys(record).filter((key) => !isWellKnownProperty(key));
		}
	});
}
const browserSearchParams = /* @__PURE__ */ new WeakMap();
function useBrowserSearchParams(pageProps, emptySearchParams) {
	const cached = browserSearchParams.get(pageProps);
	if (cached) return cached;
	let search = null;
	if (!emptySearchParams) {
		const context = getClientNavigationRenderContext();
		const snapshot = context ? use(context) : null;
		search = use(RenderedSearchContext) ?? (snapshot ? snapshot.renderedSearch ?? snapshot.search : window.location.search);
	}
	const searchParams = createClientPageSearchParams(search === null ? null : new URLSearchParams(search));
	browserSearchParams.set(pageProps, searchParams);
	return searchParams;
}
/**
* Cache Components hands a client page the query `useSearchParams()` returns,
* not the one its payload rendered, so a rewritten query stays internal.
*/
function useCanonicalSearchParams(emptySearchParams) {
	const urlSearchParams = useSearchParams();
	return useMemo(() => createClientPageSearchParams(emptySearchParams ? null : urlSearchParams), [emptySearchParams, urlSearchParams]);
}
function ClientPageRoot({ Component, pageProps, emptySearchParams }) {
	let searchParams;
	if (!isServer) searchParams = isCacheComponentsEnabled() ? useCanonicalSearchParams(emptySearchParams === true) : useBrowserSearchParams(pageProps, emptySearchParams === true);
	else if (emptySearchParams === true) searchParams = createClientPageSearchParams(null);
	else searchParams = getNavigationContext()?.getClientPageSearchParams?.(pageProps) ?? createClientPageSearchParams(null);
	return useMemo(() => createElement(Component, {
		...pageProps,
		searchParams
	}), [
		Component,
		pageProps,
		searchParams
	]);
}
//#endregion
export { ClientPageRoot, createClientPageSearchParams };
