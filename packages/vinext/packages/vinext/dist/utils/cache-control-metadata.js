import { isUnknownRecord } from "./record.js";
//#region src/utils/cache-control-metadata.ts
function readRecordField(ctx, field) {
	const value = ctx?.[field];
	return isUnknownRecord(value) ? value : void 0;
}
function readCacheControlNumberField(ctx, field) {
	const value = readRecordField(ctx, "cacheControl")?.[field] ?? ctx?.[field];
	return typeof value === "number" ? value : void 0;
}
/**
* When a `"use cache"` entry's generation started (`ctx.timestamp`), which dates
* the entry like Next.js does. Absent, malformed or future values fall back to `now`.
*/
function readCacheTimestamp(ctx, now) {
	const value = ctx?.timestamp;
	return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= now ? value : now;
}
function readCacheControlRevalidateField(ctx) {
	const value = readRecordField(ctx, "cacheControl")?.revalidate ?? ctx?.revalidate;
	return typeof value === "number" || value === false ? value : void 0;
}
function isFiniteNonNegative(value) {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
/**
* Client-reuse seconds from a resolved `cacheLife`. Shared by every emitter
* (ISR write, hit replay, prerender seed, done-script) so warm hits claim what
* the producing render claimed. Two rules: never synthesize `stale` from
* `revalidate`/`expire` (the `default` profile would license ~136y of reuse),
* and never clamp it by them (Next.js replays the stored value verbatim;
* `expire` is a serve-side ceiling, not a client bound). A literal `stale: 0`
* is still a real client claim; it must not be treated as absent.
*/
function resolveClientStaleTimeSeconds(cacheLife) {
	const stale = cacheLife?.stale;
	return isFiniteNonNegative(stale) ? stale : void 0;
}
//#endregion
export { readCacheControlNumberField, readCacheControlRevalidateField, readCacheTimestamp, resolveClientStaleTimeSeconds };
