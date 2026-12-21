//#region src/utils/cache-control-metadata.ts
/**
* Small internal helpers for reading cache-control metadata off the loosely
* typed `ctx` object the cache layer passes around. Kept local to this package
* so the Cloudflare adapters stay self-contained (these mirror the equivalent
* helpers in the vinext core).
*/
function isUnknownRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function readRecordField(ctx, field) {
	const value = ctx?.[field];
	return isUnknownRecord(value) ? value : void 0;
}
/**
* When a `"use cache"` entry's generation started (`ctx.timestamp`), which dates
* the entry like Next.js does. Absent, malformed or future values fall back to `now`.
*/
function readCacheTimestamp(ctx, now) {
	const value = ctx?.timestamp;
	return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= now ? value : now;
}
function readCacheControlNumberField(ctx, field) {
	const value = readRecordField(ctx, "cacheControl")?.[field] ?? ctx?.[field];
	return typeof value === "number" ? value : void 0;
}
//#endregion
export { isUnknownRecord, readCacheControlNumberField, readCacheTimestamp };
