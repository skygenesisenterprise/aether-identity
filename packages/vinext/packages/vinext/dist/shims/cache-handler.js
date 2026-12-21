import { shareIsolatePromise } from "../server/isolate-shared-promise.js";
import { readCacheControlNumberField, readCacheControlRevalidateField, readCacheTimestamp } from "../utils/cache-control-metadata.js";
//#region src/shims/cache-handler.ts
var NoOpCacheHandler = class {
	async get(_key, _ctx) {
		return null;
	}
	async set(_key, _data, _ctx) {}
	async revalidateTag(_tags, _durations) {}
};
const DEFAULT_MEMORY_CACHE_MAX_SIZE = 52428800;
function estimateStringMapSize(map) {
	if (!map) return 0;
	let size = 0;
	for (const [key, value] of Object.entries(map)) {
		size += key.length;
		if (Array.isArray(value)) for (const item of value) size += item.length;
		else size += value.length;
	}
	return size;
}
function estimateIncrementalCacheValueSize(value) {
	if (value === null) return 25;
	switch (value.kind) {
		case "FETCH": return JSON.stringify(value.data ?? "").length;
		case "PAGES": return value.html.length + JSON.stringify(value.pageData ?? {}).length + estimateStringMapSize(value.headers);
		case "APP_PAGE": return value.html.length + (value.rscData?.byteLength ?? 0) + (value.postponed?.length ?? 0) + estimateStringMapSize(value.headers);
		case "APP_ROUTE": return value.body.byteLength + estimateStringMapSize(value.headers);
		case "REDIRECT": return JSON.stringify(value.props ?? {}).length;
		case "IMAGE": return value.buffer.byteLength + value.extension.length + value.etag.length;
		default: return JSON.stringify(value).length;
	}
}
function resolveMemoryCacheMaxSize(options) {
	if (typeof options === "number") return options;
	if (typeof options?.cacheMaxMemorySize === "number") return options.cacheMaxMemorySize;
	if (typeof options?.maxMemoryCacheSize === "number") return options.maxMemoryCacheSize;
	return DEFAULT_MEMORY_CACHE_MAX_SIZE;
}
function readStringArrayField(ctx, field) {
	const value = ctx?.[field];
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === "string");
}
function readPositiveNumberField(ctx, field) {
	const value = ctx?.[field];
	return typeof value === "number" && value > 0 ? value : void 0;
}
var MemoryCacheHandler = class {
	store = /* @__PURE__ */ new Map();
	tagsManifest = /* @__PURE__ */ new Map();
	maxMemoryCacheSize;
	currentMemoryCacheSize = 0;
	constructor(options) {
		this.maxMemoryCacheSize = resolveMemoryCacheMaxSize(options);
	}
	estimateEntrySize(entry) {
		return estimateIncrementalCacheValueSize(entry.value) + entry.tags.reduce((sum, tag) => sum + tag.length, 0) + 64;
	}
	deleteEntry(key) {
		const existing = this.store.get(key);
		if (!existing) return;
		this.currentMemoryCacheSize -= this.estimateEntrySize(existing);
		this.store.delete(key);
	}
	touchEntry(key, entry) {
		this.store.delete(key);
		this.store.set(key, entry);
	}
	evictLeastRecentlyUsed() {
		while (this.maxMemoryCacheSize > 0 && this.currentMemoryCacheSize > this.maxMemoryCacheSize) {
			const oldestKey = this.store.keys().next().value;
			if (oldestKey === void 0) return;
			this.deleteEntry(oldestKey);
		}
	}
	async get(key, ctx) {
		const entry = this.store.get(key);
		if (!entry) return null;
		const now = Date.now();
		let hasStaleTag = false;
		for (const tag of entry.tags) {
			if (this.isTagExpired(tag, entry.lastModified, now)) {
				this.deleteEntry(key);
				return null;
			}
			hasStaleTag ||= this.isTagStale(tag, entry.lastModified);
		}
		for (const tag of readStringArrayField(ctx, "softTags")) {
			if (this.isTagExpired(tag, entry.lastModified, now)) return null;
			hasStaleTag ||= this.isTagStale(tag, entry.lastModified);
		}
		this.touchEntry(key, entry);
		if (entry.expireAt !== null && now > entry.expireAt) return {
			lastModified: entry.lastModified,
			value: entry.value,
			cacheState: "expired",
			cacheControl: entry.cacheControl
		};
		const requestedRevalidate = readPositiveNumberField(ctx, "revalidate");
		const requestedRevalidateAt = requestedRevalidate === void 0 ? null : entry.lastModified + requestedRevalidate * 1e3;
		if (hasStaleTag || entry.revalidateAt !== null && now > entry.revalidateAt || requestedRevalidateAt !== null && now > requestedRevalidateAt) return {
			lastModified: entry.lastModified,
			value: entry.value,
			cacheState: "stale",
			cacheControl: entry.cacheControl
		};
		return {
			lastModified: entry.lastModified,
			value: entry.value,
			cacheControl: entry.cacheControl
		};
	}
	async set(key, data, ctx) {
		const tagSet = /* @__PURE__ */ new Set();
		if (data && "tags" in data && Array.isArray(data.tags)) for (const tag of data.tags) tagSet.add(tag);
		for (const tag of readStringArrayField(ctx, "tags")) tagSet.add(tag);
		const tags = [...tagSet];
		let effectiveRevalidate = readCacheControlRevalidateField(ctx);
		const effectiveExpire = readCacheControlNumberField(ctx, "expire");
		const effectiveStale = readCacheControlNumberField(ctx, "stale");
		if (data && "revalidate" in data && typeof data.revalidate === "number") effectiveRevalidate = data.revalidate;
		else if (data && "revalidate" in data && data.revalidate === false) effectiveRevalidate ??= false;
		if (effectiveRevalidate === 0) return;
		const now = readCacheTimestamp(ctx, Date.now());
		const revalidateAt = typeof effectiveRevalidate === "number" && effectiveRevalidate > 0 ? now + effectiveRevalidate * 1e3 : null;
		const expireAt = typeof effectiveExpire === "number" && effectiveExpire > 0 ? now + effectiveExpire * 1e3 : null;
		const cacheControl = typeof effectiveRevalidate === "number" || effectiveRevalidate === false ? {
			revalidate: effectiveRevalidate,
			...effectiveExpire === void 0 ? {} : { expire: effectiveExpire },
			...effectiveStale === void 0 ? {} : { stale: effectiveStale }
		} : void 0;
		if (this.maxMemoryCacheSize === 0) return;
		const entry = {
			value: data,
			tags,
			lastModified: now,
			revalidateAt,
			expireAt,
			cacheControl
		};
		const entrySize = this.estimateEntrySize(entry);
		if (entrySize > this.maxMemoryCacheSize) {
			this.deleteEntry(key);
			return;
		}
		this.deleteEntry(key);
		this.store.set(key, entry);
		this.currentMemoryCacheSize += entrySize;
		this.evictLeastRecentlyUsed();
	}
	async revalidateTag(tags, durations) {
		const tagList = Array.isArray(tags) ? tags : [tags];
		const now = Date.now();
		for (const tag of tagList) {
			const existing = this.tagsManifest.get(tag) ?? {};
			if (durations) this.tagsManifest.set(tag, {
				...existing,
				stale: now,
				...durations.expire === void 0 ? {} : { expired: now + durations.expire * 1e3 }
			});
			else this.tagsManifest.set(tag, {
				...existing,
				expired: now
			});
		}
	}
	isTagExpired(tag, lastModified, now) {
		const expired = this.tagsManifest.get(tag)?.expired;
		return expired !== void 0 && expired <= now && expired >= lastModified;
	}
	isTagStale(tag, lastModified) {
		const stale = this.tagsManifest.get(tag)?.stale;
		return stale !== void 0 && stale > lastModified;
	}
	resetRequestCache() {}
};
const HANDLER_KEY = Symbol.for("vinext.cacheHandler");
const CONFIGURED_HANDLER_KEY = Symbol.for("vinext.configuredCacheHandler");
const EXPLICIT_HANDLER_KEY = Symbol.for("vinext.explicitCacheHandler");
const LAZY_HANDLER_KEY = Symbol.for("vinext.lazyCacheHandler");
const globalHandlers = globalThis;
var LazyDataCacheHandler = class {
	load;
	resolved;
	loadedHandler;
	constructor(load) {
		this.load = load;
	}
	resolve() {
		return this.resolved ??= shareIsolatePromise(this.load().then(() => {
			const registered = globalHandlers[HANDLER_KEY];
			if (registered && registered !== this) {
				this.loadedHandler = registered;
				return registered;
			}
			const fallback = new MemoryCacheHandler();
			globalHandlers[HANDLER_KEY] = fallback;
			globalHandlers[CONFIGURED_HANDLER_KEY] = fallback;
			delete globalHandlers[LAZY_HANDLER_KEY];
			this.loadedHandler = fallback;
			return fallback;
		}));
	}
	async get(key, ctx) {
		return (await this.resolve()).get(key, ctx);
	}
	async set(key, data, ctx) {
		await (await this.resolve()).set(key, data, ctx);
	}
	async revalidateTag(tags, durations) {
		await (await this.resolve()).revalidateTag(tags, durations);
	}
	resetRequestCache() {
		this.loadedHandler?.resetRequestCache?.();
	}
};
function getActiveHandler() {
	return globalHandlers[HANDLER_KEY] ?? (globalHandlers[HANDLER_KEY] = new MemoryCacheHandler());
}
function configureMemoryCacheHandler(options) {
	const current = globalHandlers[HANDLER_KEY];
	if (current && !(current instanceof MemoryCacheHandler)) return;
	globalHandlers[HANDLER_KEY] = new MemoryCacheHandler(options);
}
function setDataCacheHandler(handler) {
	globalHandlers[HANDLER_KEY] = handler;
	globalHandlers[EXPLICIT_HANDLER_KEY] = handler;
	delete globalHandlers[LAZY_HANDLER_KEY];
}
/**
* Lazily keep the first declaratively configured handler shared across
* duplicated stage modules. Imperative setters remain able to replace it.
*/
function registerDataCacheHandler(factory) {
	if (globalHandlers[EXPLICIT_HANDLER_KEY] !== void 0 || globalHandlers[CONFIGURED_HANDLER_KEY] !== void 0) return;
	const handler = factory();
	if (globalHandlers[EXPLICIT_HANDLER_KEY] !== void 0 || globalHandlers[CONFIGURED_HANDLER_KEY] !== void 0) return;
	globalHandlers[HANDLER_KEY] = handler;
	globalHandlers[CONFIGURED_HANDLER_KEY] = handler;
	delete globalHandlers[LAZY_HANDLER_KEY];
}
/** Register a lightweight proxy that imports the configured handler on first use. */
function registerLazyDataCacheHandler(load) {
	if (globalHandlers[EXPLICIT_HANDLER_KEY] !== void 0 || globalHandlers[CONFIGURED_HANDLER_KEY] !== void 0 || globalHandlers[LAZY_HANDLER_KEY] !== void 0) return;
	const handler = new LazyDataCacheHandler(load);
	globalHandlers[HANDLER_KEY] = handler;
	globalHandlers[LAZY_HANDLER_KEY] = handler;
}
function getDataCacheHandler() {
	return getActiveHandler();
}
function setCacheHandler(handler) {
	setDataCacheHandler(handler);
}
function getCacheHandler() {
	return getDataCacheHandler();
}
//#endregion
export { MemoryCacheHandler, NoOpCacheHandler, configureMemoryCacheHandler, getCacheHandler, getDataCacheHandler, registerDataCacheHandler, registerLazyDataCacheHandler, setCacheHandler, setDataCacheHandler };
