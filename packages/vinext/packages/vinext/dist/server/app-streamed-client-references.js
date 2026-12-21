import { getOrCreateAls } from "../shims/internal/als-registry.js";
import { tagPromiseWithRequest } from "./isolate-shared-promise.js";
import { escapeHtmlAttr } from "./html.js";
import * as ReactDOM from "react-dom";
import { setOnClientReference } from "@vitejs/plugin-rsc/ssr";
//#region src/server/app-streamed-client-references.ts
/**
* Stream the client references an SSR render may show before they load, and
* link every client reference's scripts with the render's CSP nonce and the
* configured crossOrigin, and its stylesheets with the configured crossOrigin.
*
* A render waits for its route's client references before it starts, except
* those whose modules evaluate asynchronously (top-level await). Like Next.js,
* it streams those: React suspends on one until it loads, showing the nearest
* Suspense fallback first.
*
* plugin-rsc links a client module's stylesheets as the render reads its
* exports, so a streamed module would link them wherever it rendered once
* loaded, which depends on how long it took. Instead, a render links a
* streamed reference's stylesheets in the route's import order, as Next.js's
* Turbopack build does: just before the first reference after it links its
* own, or after the shell's stylesheets when none does. Its scripts link as the
* Flight stream names it.
*
* plugin-rsc hints a client module's scripts without the render's nonce, which
* a nonce-based CSP blocks, and always as anonymous, so under
* `crossOrigin: "use-credentials"` the browser fetches the module the page
* then imports without credentials. React keeps the first hint for each
* script, so a render with either hints them first, with both, as Next.js does.
* plugin-rsc also links its stylesheets as anonymous whatever the config, so a
* render links them first with the configured crossOrigin too. Unlike Next.js,
* it links them as anonymous when that's unset: Vite's preload helper always
* links a lazily imported module's stylesheets as anonymous, and a later page
* doing so would fail the CORS check on the no-cors copy the browser cached.
*/
const WRAPPED = Symbol.for("vinext.streamedClientReferences.wrapped");
const STYLESHEET_PRECEDENCE = "vite-rsc/client-reference";
const referenceDeps = /* @__PURE__ */ new Map();
const renderStorage = getOrCreateAls("vinext.streamedClientReferences");
function hintsScripts(render) {
	return !!render.nonce || render.crossOrigin === "use-credentials";
}
function linkScripts(deps, render) {
	const options = {
		as: "script",
		crossOrigin: render.crossOrigin,
		fetchPriority: "low",
		nonce: render.nonce
	};
	for (const href of deps.js) ReactDOM.preloadModule(href, options);
}
function linkStylesheets(hrefs, render) {
	const options = {
		as: "style",
		crossOrigin: render.crossOrigin,
		precedence: STYLESHEET_PRECEDENCE
	};
	for (const href of hrefs) ReactDOM.preinit(href, options);
}
/**
* Before reference `id` links its stylesheets, link those of the streamed
* references that come before it in import order.
*/
function linkStreamedStylesheetsBefore(render, id) {
	const position = render.positions.get(id);
	if (position === void 0) return;
	while (render.unlinked.length > 0 && render.positions.get(render.unlinked[0]) < position) {
		const hrefs = referenceDeps.get(render.unlinked.shift())?.css ?? [];
		for (const href of hrefs) render.linkedStylesheets.add(href);
		linkStylesheets(hrefs, render);
	}
}
/**
* Wrap plugin-rsc's client-reference loader before any client reference
* loads; a production build calls this as its SSR entry starts. `asyncIds` are
* the references any route may stream, and `getLoader` returns a reference's
* own loader from the client-references module.
*/
function wrapClientReferenceRequire(asyncIds, getLoader) {
	const load = globalThis.__vite_rsc_client_require__;
	if (typeof load !== "function" || WRAPPED in load) return;
	setOnClientReference(({ id, deps }) => {
		referenceDeps.set(id, deps);
		const render = renderStorage.getStore();
		if (render && !render.streamed.has(id)) for (const href of deps.css) render.linkedStylesheets.add(href);
	});
	const loads = /* @__PURE__ */ new Map();
	const wrapped = (id) => {
		const render = renderStorage.getStore();
		if (render?.streamed.has(id)) {
			const deps = referenceDeps.get(id);
			if (deps) linkScripts(deps, render);
		}
		let loading = loads.get(id);
		if (!loading) {
			const loader = asyncIds.has(id) ? getLoader(id) : void 0;
			loading = tagPromiseWithRequest(Promise.all([load(id), loader?.()]).then(([mod, exports]) => new Proxy(mod, { get(target, key, receiver) {
				const render = renderStorage.getStore();
				if (render) {
					if (exports !== void 0 && render.streamed.has(id)) return Reflect.get(exports, key);
					linkStreamedStylesheetsBefore(render, id);
					const deps = referenceDeps.get(id);
					if (deps && key in target) {
						linkStylesheets(deps.css, render);
						if (hintsScripts(render)) linkScripts(deps, render);
					}
				}
				return Reflect.get(target, key, receiver);
			} })));
			loads.set(id, loading);
		}
		return loading;
	};
	Object.defineProperty(wrapped, WRAPPED, { value: true });
	globalThis.__vite_rsc_client_require__ = wrapped;
}
function createStreamedClientReferences(route, nonce, crossOrigin) {
	const streamed = new Set(route?.streamed);
	return {
		nonce,
		crossOrigin,
		streamed,
		positions: new Map(route?.references.map((id, index) => [id, index])),
		unlinked: route?.references.filter((id) => streamed.has(id)) ?? [],
		linkedStylesheets: /* @__PURE__ */ new Set()
	};
}
/**
* Forget the stylesheets a discarded render linked, so the render that
* replaces it links them again.
*/
function resetStreamedClientReferences(render, route) {
	if (!render) return;
	render.unlinked = route?.references.filter((id) => render.streamed.has(id)) ?? [];
	render.linkedStylesheets.clear();
}
/** Run a render, and the Flight stream it reads, with its streamed references. */
function runWithStreamedClientReferences(render, fn) {
	return renderStorage.run(render, fn);
}
/**
* The `<head>` links of the streamed stylesheets a render's shell left
* unlinked, those of streamed references after every reference it rendered.
*/
function renderStreamedStylesheets(render) {
	const hrefs = /* @__PURE__ */ new Set();
	for (const id of render.unlinked.splice(0)) for (const href of referenceDeps.get(id)?.css ?? []) if (!render.linkedStylesheets.has(href)) hrefs.add(href);
	const crossOrigin = render.crossOrigin === "use-credentials" ? "use-credentials" : "";
	let html = "";
	for (const href of hrefs) {
		render.linkedStylesheets.add(href);
		html += `<link rel="stylesheet" href="${escapeHtmlAttr(href)}" data-precedence="${STYLESHEET_PRECEDENCE}" crossorigin="${crossOrigin}"/>`;
	}
	return html;
}
//#endregion
export { createStreamedClientReferences, renderStreamedStylesheets, resetStreamedClientReferences, runWithStreamedClientReferences, wrapClientReferenceRequire };
