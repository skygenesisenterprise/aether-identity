//#region src/utils/cache-control-metadata.d.ts
/**
 * Small internal helpers for reading cache-control metadata off the loosely
 * typed `ctx` object the cache layer passes around. Kept local to this package
 * so the Cloudflare adapters stay self-contained (these mirror the equivalent
 * helpers in the vinext core).
 */
export declare function isUnknownRecord(value: unknown): value is Record<string, unknown>;
/**
 * When a `"use cache"` entry's generation started (`ctx.timestamp`), which dates
 * the entry like Next.js does. Absent, malformed or future values fall back to `now`.
 */
export declare function readCacheTimestamp(ctx: Record<string, unknown> | undefined, now: number): number;
export declare function readCacheControlNumberField(ctx: Record<string, unknown> | undefined, field: string): number | undefined;
//#endregion