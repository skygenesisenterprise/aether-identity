//#region src/server/nitro-public-files-plugin.ts
/**
* Nitro runtime plugin that lets vinext serve the files in `public/`.
*
* Nitro's static handler answers a request for a public file before any app
* handler runs, so middleware would never see it. The plugin sends those
* requests to vinext instead. vinext's router then decides which public file
* a request resolves to, for example the destination of a rewrite, but only
* the static handler can read the file from the server output. The plugin
* publishes an asset fetcher that sends a request back through the Nitro app,
* where the static handler answers it.
*
* This module runs in Nitro's server bundle, separate from vinext's request
* handlers, so it imports nothing and shares state through `globalThis`.
*/
const NITRO_ASSETS_KEY = "vinext.nitro.assets";
const ASSET_REQUEST_HEADER = "x-vinext-nitro-asset";
const STATIC_METHODS = /* @__PURE__ */ new Set(["GET", "HEAD"]);
const ENCODING_EXTENSIONS = /* @__PURE__ */ new Map([
	["br", ".br"],
	["gzip", ".gz"],
	["zstd", ".zst"]
]);
/**
* The pathnames h3 can give Nitro's static handler for a request URL. srvx
* usually hands h3 the URL's path up to the query as it is, so a literal `#`
* stays in it, but parses the URL fully when the path needs normalizing.
*/
function getRequestPathnames(url) {
	const parsed = new URL(url).pathname;
	const start = url.indexOf("/", url.indexOf("://") + 3);
	if (start === -1) return [parsed];
	const query = url.indexOf("?", start);
	const raw = url.slice(start, query === -1 ? void 0 : query);
	return raw === parsed ? [parsed] : [parsed, raw];
}
/**
* The pathname h3 2.0.1-rc.22, which the pinned Nitro uses, gives Nitro's
* static handler. When it creates the request event, it decodes a pathname
* that contains `%` except for `%25`, and the URL parser then resolves the
* result again, for example `\` and `..` segments. Returns `undefined` when
* h3 fails the request instead. Newer h3 releases leave decoding to Nitro, so
* the plugin also looks up the pathname without this step.
*/
function toH3Pathname(pathname) {
	if (!pathname.includes("%")) return pathname;
	try {
		const url = new URL("http://localhost");
		url.pathname = decodeURI(pathname.replace(/%25/g, "%2525"));
		return url.pathname;
	} catch {
		return;
	}
}
/**
* The key Nitro's static handler looks a pathname up under, following
* `runtime/internal/static.mjs`: without one trailing slash and decoded
* except for `%2F`.
*/
function toAssetId(pathname) {
	const id = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
	try {
		return decodeURIComponent(id.replace(/%2f/gi, "%252F"));
	} catch {
		return id;
	}
}
/**
* Whether Nitro's static handler would answer a request for a pathname with
* a public file. It looks h3's pathname up under its key, and then as a
* directory with an `index.html`, each first with the extension of a
* compressed copy for every encoding the request accepts.
*/
function isPublicFilePathname(pathname, extensions, publicAssets) {
	const id = toAssetId(pathname);
	const index = id.endsWith("/") ? `${id}index.html` : `${id}/index.html`;
	return extensions.some((extension) => publicAssets.has(id + extension) || publicAssets.has(index + extension));
}
function isPublicFileRequest(request, publicAssets) {
	if (!STATIC_METHODS.has(request.method)) return false;
	const extensions = [""];
	for (const encoding of request.headers.get("accept-encoding")?.split(",") ?? []) {
		const [name, ...params] = encoding.split(";");
		const quality = params.map((param) => param.trim().split("=")).find(([key]) => key.toLowerCase() === "q")?.[1];
		if ((quality === void 0 ? 1 : Number.parseFloat(quality)) <= 0) continue;
		const extension = ENCODING_EXTENSIONS.get(name.trim().toLowerCase());
		if (extension) extensions.push(extension);
	}
	return getRequestPathnames(request.url).some((pathname) => [pathname, toH3Pathname(pathname)].some((candidate) => candidate !== void 0 && isPublicFilePathname(candidate, extensions, publicAssets)));
}
function createNitroPublicFilesPlugin(options) {
	const publicAssets = new Set(options.publicAssets);
	return (nitroApp) => {
		const appFetch = nitroApp.fetch;
		const token = crypto.randomUUID();
		Reflect.set(globalThis, Symbol.for(NITRO_ASSETS_KEY), {
			async fetch(request) {
				const { pathname } = new URL(request.url);
				const h3Pathname = toH3Pathname(pathname);
				if (h3Pathname === void 0 || toAssetId(h3Pathname) !== toAssetId(pathname)) return new Response(null, { status: 404 });
				const headers = new Headers(request.headers);
				headers.set(ASSET_REQUEST_HEADER, token);
				return appFetch(new Request(request, { headers }));
			},
			isAssetRequest: (request) => request.headers.get(ASSET_REQUEST_HEADER) === token
		});
		if (publicAssets.size > 0) nitroApp.fetch = (request) => {
			if (!isPublicFileRequest(request, publicAssets)) return appFetch(request);
			return Promise.resolve().then(() => options.fetchApp(request)).catch((error) => {
				console.error("[vinext]", error);
				nitroApp.captureError?.(error, { tags: ["vinext"] });
				return new Response(null, { status: 500 });
			});
		};
	};
}
//#endregion
export { NITRO_ASSETS_KEY, createNitroPublicFilesPlugin };
