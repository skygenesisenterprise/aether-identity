import { CLIENT_REFERENCE_CHUNK_KIND } from "../../utils/client-reference-chunks.js";
//#region src/shims/internal/client-reference-loader.ts
/**
* Loads App Router client references in production builds from the chunks
* their Flight rows name, as React's webpack binding does in Next.js. The
* browser entry names none of those chunks, so its hash doesn't change when a
* client reference is added or changes.
*
* React calls `__webpack_chunk_load__` for each chunk a reference's row names
* (see server/app-client-reference-manifest.ts), and requires the reference
* once they load. Its module chunk registers the reference as it evaluates
* (see plugins/rsc-client-reference-loaders.ts). The other chunks load the way
* Vite's preload helper loads a dynamic import's dependencies: JS chunks are
* modulepreloaded, the module chunk evaluates once its stylesheets load, and
* a failure dispatches `vite:preloadError`.
*/
const registered = /* @__PURE__ */ new Map();
function registerClientReference(key, exports) {
	registered.set(key, exports);
}
/** What @vitejs/plugin-rsc/browser calls as `clientReferences.default[key]()`. */
const clientReferences = new Proxy({}, { get(_target, key) {
	if (typeof key !== "string" || key === "then") return void 0;
	return async () => {
		const exports = registered.get(key);
		if (!exports) throw new Error(`client reference not found '${key}'`);
		return exports;
	};
} });
function isLinked(href, stylesheet) {
	for (const link of document.getElementsByTagName("link")) if (link.href === href && (!stylesheet || link.rel === "stylesheet")) return true;
	return false;
}
function appendLink(url, stylesheet) {
	const href = new URL(url, document.baseURI).href;
	if (isLinked(href, stylesheet)) return null;
	const link = document.createElement("link");
	link.rel = stylesheet ? "stylesheet" : "modulepreload";
	if (!stylesheet) link.as = "script";
	link.crossOrigin = "";
	link.href = href;
	const nonceMeta = document.querySelector("meta[property=csp-nonce]");
	const nonce = nonceMeta?.nonce || nonceMeta?.getAttribute("nonce");
	if (nonce) link.setAttribute("nonce", nonce);
	document.head.appendChild(link);
	return link;
}
const stylesheets = /* @__PURE__ */ new Map();
/**
* Resolves once the stylesheet loads or fails. React keeps a failed chunk's
* promise for the rest of the session, so rejecting would fail every client
* reference that shares the stylesheet, even once the network recovers. As in
* Next.js, a reference renders without a stylesheet that fails to load, and
* `vite:preloadError` still lets the app reload the page.
*/
function loadStylesheet(url) {
	const href = new URL(url, document.baseURI).href;
	let loaded = stylesheets.get(href);
	if (loaded) return loaded;
	const link = appendLink(url, true);
	loaded = link ? new Promise((resolve) => {
		link.addEventListener("load", () => resolve());
		link.addEventListener("error", () => {
			const event = new Event("vite:preloadError", { cancelable: true });
			event.payload = /* @__PURE__ */ new Error(`Unable to preload CSS for ${url}`);
			window.dispatchEvent(event);
			resolve();
		});
	}) : Promise.resolve();
	stylesheets.set(href, loaded);
	return loaded;
}
function loadChunk(chunkId) {
	const url = chunkId.slice(1);
	switch (chunkId[0]) {
		case CLIENT_REFERENCE_CHUNK_KIND.module: {
			const [file, ...css] = url.split("\n");
			return Promise.all(css.map(loadStylesheet)).then(() => import(
				/* @vite-ignore */
				file
));
		}
		case CLIENT_REFERENCE_CHUNK_KIND.preload:
			appendLink(url, false);
			return Promise.resolve();
		default: return Promise.reject(/* @__PURE__ */ new Error(`[vinext] Unknown client reference chunk '${chunkId}'`));
	}
}
globalThis["__webpack_chunk_load__"] = loadChunk;
//#endregion
export { clientReferences, registerClientReference };
