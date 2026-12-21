import { createStaticAssetRequest, resolveStaticAssetSignal } from "./worker-utils.js";
import { NITRO_ASSETS_KEY } from "./nitro-public-files-plugin.js";
//#region src/server/nitro-public-files.ts
function getNitroAssets() {
	const assets = Reflect.get(globalThis, Symbol.for(NITRO_ASSETS_KEY));
	if (!assets) throw new Error("[vinext] The Nitro public files plugin did not run.");
	return assets;
}
function notFound() {
	return new Response(null, { status: 404 });
}
/**
* Wrap the App Router SSR service that Nitro dispatches requests to, so a
* public file the router resolves is served by Nitro's static handler.
*/
function withNitroPublicFiles(entry) {
	return { async fetch(request) {
		const assets = getNitroAssets();
		if (assets.isAssetRequest(request)) return notFound();
		const response = await entry.fetch(request);
		return await resolveStaticAssetSignal(response, { fetchAsset: (path, requestHeaders) => assets.fetch(createStaticAssetRequest(path, request, requestHeaders)) }) ?? response;
	} };
}
/**
* Give the Pages Router worker that Nitro dispatches requests to an asset
* fetcher that reads files through Nitro's static handler.
*/
function withNitroPagesPublicFiles(worker) {
	return { fetch(request, env, ctx) {
		const assets = getNitroAssets();
		if (assets.isAssetRequest(request)) return notFound();
		return worker.fetch(request, env, {
			...ctx,
			assets
		});
	} };
}
//#endregion
export { withNitroPagesPublicFiles, withNitroPublicFiles };
