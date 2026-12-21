import React from "react";
//#region src/shims/caught-not-found-boundaries.ts
/**
* The parallel slot not-found boundaries that caught a slot's notFound() in
* the document. Fizz has no error boundaries, so a slot page's notFound()
* rejects the shell; the App Router SSR entry then renders the document again
* from the same Flight payload, with the boundaries that would have caught it
* on the client rendering their fallback (Next.js renders them in the browser
* after an empty error shell). The browser reads the same ids from
* `self.__VINEXT_CAUGHT_NOT_FOUND__`, so those boundaries hydrate caught. Only
* the boundaries the document rendered are sent, since one inside another
* caught boundary never mounts to consume its id.
*
* Stored on a global symbol so duplicate module instances share one context,
* and null in react-server, which has no createContext.
*/
const CAUGHT_NOT_FOUND_BOUNDARIES_CONTEXT_KEY = Symbol.for("vinext.caughtNotFoundBoundariesContext");
const CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL = "__VINEXT_CAUGHT_NOT_FOUND__";
function getCaughtNotFoundBoundariesContext() {
	if (typeof React.createContext !== "function") return null;
	const globalState = globalThis;
	globalState[CAUGHT_NOT_FOUND_BOUNDARIES_CONTEXT_KEY] ??= React.createContext(null);
	return globalState[CAUGHT_NOT_FOUND_BOUNDARIES_CONTEXT_KEY];
}
const CaughtNotFoundBoundariesContext = getCaughtNotFoundBoundariesContext();
function withCaughtNotFoundBoundaries(boundaries, children) {
	return CaughtNotFoundBoundariesContext ? React.createElement(CaughtNotFoundBoundariesContext.Provider, { value: boundaries }, children) : children;
}
/** Whether the boundary with this id caught a notFound() in the document. */
function useCaughtNotFoundBoundary(id) {
	const serverBoundaries = React.useContext(CaughtNotFoundBoundariesContext);
	if (id === void 0) return false;
	if (typeof window === "undefined") {
		if (serverBoundaries?.ids.has(id) !== true) return false;
		serverBoundaries.rendered.add(id);
		return true;
	}
	return globalThis[CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL]?.includes(id) === true;
}
/** A hydrated boundary consumes its id, so a later mount renders its children. */
function consumeCaughtNotFoundBoundary(id) {
	if (id === void 0 || typeof window === "undefined") return;
	const ids = globalThis[CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL];
	const index = ids?.indexOf(id) ?? -1;
	if (index !== -1) ids.splice(index, 1);
}
//#endregion
export { CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL, CaughtNotFoundBoundariesContext, consumeCaughtNotFoundBoundary, useCaughtNotFoundBoundary, withCaughtNotFoundBoundaries };
