//#region src/utils/cache-control-metadata.d.ts
export declare function readCacheControlNumberField(ctx: Record<string, unknown> | undefined, field: string): number | undefined;
/**
 * When a `"use cache"` entry's generation started (`ctx.timestamp`), which dates
 * the entry like Next.js does. Absent, malformed or future values fall back to `now`.
 */
export declare function readCacheTimestamp(ctx: Record<string, unknown> | undefined, now: number): number;
export declare function readCacheControlRevalidateField(ctx: Record<string, unknown> | undefined): number | false | undefined;
/**
 * Client-reuse seconds from a resolved `cacheLife`. Shared by every emitter
 * (ISR write, hit replay, prerender seed, done-script) so warm hits claim what
 * the producing render claimed. Two rules: never synthesize `stale` from
 * `revalidate`/`expire` (the `default` profile would license ~136y of reuse),
 * and never clamp it by them (Next.js replays the stored value verbatim;
 * `expire` is a serve-side ceiling, not a client bound). A literal `stale: 0`
 * is still a real client claim; it must not be treated as absent.
 */
export declare function resolveClientStaleTimeSeconds(cacheLife: {
  stale?: number;
} | null | undefined): number | undefined;
//#endregion