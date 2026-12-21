import { STATIC_ASSET_CACHE_PATH } from "./static-assets-adapter.shared.js";
import { DefaultCdnCacheAdapter } from "vinext/shims/cdn-cache";
import { getRequestExecutionContext } from "vinext/shims/request-context";
//#region src/cache/static-assets-adapter.runtime.ts
async function cacheAssetId(key) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function isMetadata(value) {
	return value !== null && typeof value === "object" && "kind" in value && (value.kind === "html" || value.kind === "rsc" || value.kind === "route" || value.kind === "pages" || value.kind === "redirect" || value.kind === "not-found") && "lastModified" in value && typeof value.lastModified === "number";
}
var StaticAssetsCacheAdapter = class {
	assets;
	hasPrerenderedPages = true;
	ownsBackgroundRevalidation = false;
	index;
	pendingIndex;
	constructor(assets) {
		this.assets = assets;
	}
	loadIndex() {
		if (this.index !== void 0) return Promise.resolve(this.index);
		if (this.pendingIndex) return this.pendingIndex;
		const ctx = getRequestExecutionContext();
		if (!ctx) return this.fetchIndex();
		const pending = this.fetchIndex().finally(() => {
			if (this.pendingIndex === pending) this.pendingIndex = void 0;
		});
		this.pendingIndex = pending;
		ctx.waitUntil(pending.catch(() => {}));
		return pending;
	}
	async fetchIndex() {
		const response = await this.assets.fetch(`https://vinext.invalid${STATIC_ASSET_CACHE_PATH}/index.json`);
		if (!response.ok) {
			response.body?.cancel().catch(() => {});
			if (response.status === 404) this.index = null;
			return null;
		}
		const value = await response.json();
		return this.index = value !== null && typeof value === "object" ? value : null;
	}
	async get(key) {
		const id = await cacheAssetId(key);
		const metadata = (await this.loadIndex())?.[id];
		if (!isMetadata(metadata)) return null;
		const extension = metadata.kind;
		const bodyResponse = await this.assets.fetch(`https://vinext.invalid${STATIC_ASSET_CACHE_PATH}/${id}.${extension}`);
		if (!bodyResponse.ok) return null;
		let value;
		if (metadata.kind === "not-found") {
			await bodyResponse.body?.cancel();
			value = null;
		} else if (metadata.kind === "redirect") value = {
			kind: "REDIRECT",
			props: await bodyResponse.json()
		};
		else if (metadata.kind === "pages") {
			const { html, pageData } = await bodyResponse.json();
			value = {
				kind: "PAGES",
				html,
				pageData,
				headers: metadata.headers,
				status: metadata.status
			};
		} else if (metadata.kind === "html") value = {
			kind: "APP_PAGE",
			html: await bodyResponse.text(),
			rscData: void 0,
			headers: metadata.headers,
			postponed: void 0,
			prerendered: true,
			status: metadata.status
		};
		else if (metadata.kind === "rsc") value = {
			kind: "APP_PAGE",
			html: "",
			rscData: await bodyResponse.arrayBuffer(),
			headers: metadata.headers,
			postponed: void 0,
			prerendered: true,
			status: metadata.status
		};
		else value = {
			kind: "APP_ROUTE",
			body: await bodyResponse.arrayBuffer(),
			headers: metadata.headers ?? {},
			status: metadata.status ?? 200
		};
		return {
			lastModified: metadata.lastModified,
			...metadata.cacheControl ? { cacheControl: metadata.cacheControl } : {},
			value
		};
	}
	async set(_key, _data, _ctx) {}
	buildResponseHeaders(input) {
		return { "Cache-Control": input.pendingDynamicCheck ? "no-store, must-revalidate" : input.cacheControl };
	}
	buildResponseIdentityHeaders() {
		const buildId = process.env.__VINEXT_RSC_BUILD_IDENTITY || process.env.__VINEXT_BUILD_ID;
		return buildId ? { "X-Vinext-Build-Id": buildId } : {};
	}
	async revalidateTag(_tags, _durations) {}
};
function createStaticAssetsCacheAdapter({ env, options } = {}) {
	if (process.env.VINEXT_PRERENDER === "1") return new DefaultCdnCacheAdapter(process.env.__VINEXT_RSC_BUILD_IDENTITY || process.env.__VINEXT_BUILD_ID);
	const binding = options?.binding ?? "ASSETS";
	const assets = env?.[binding];
	if (!assets || typeof assets !== "object" || !("fetch" in assets) || typeof assets.fetch !== "function") throw new Error(`[vinext] Static Assets binding \`${binding}\` is not configured.`);
	return new StaticAssetsCacheAdapter(assets);
}
//#endregion
export { StaticAssetsCacheAdapter, createStaticAssetsCacheAdapter as default };
