//#region src/cache-policy.d.ts
export type CachePolicy = {
  createdAt: number;
  initialAge: number;
  freshUntil: number;
  swrUntil: number;
};
/**
 * `generatedAt` dates the response from when its generation started: it is at least that old,
 * and its stale-while-revalidate window still ends that long after its max-age.
 */
export declare function deriveCachePolicy(headers: Headers, now?: number, generatedAt?: number): CachePolicy;
export declare function representationAge(createdAt: number, initialAge: number, now?: number): number;
export declare function edgeCacheControl(freshUntil: number, swrUntil: number, now?: number, hasRevalidator?: boolean): string;
//#endregion