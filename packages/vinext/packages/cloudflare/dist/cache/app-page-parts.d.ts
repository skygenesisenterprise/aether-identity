//#region src/cache/app-page-parts.d.ts
/**
 * Whether the response-stage props select an App page's own document or RSC
 * payload, the two parts Next.js keeps in one entry, rather than a variant.
 */
export declare function isCanonicalAppPage(responseStageProps: unknown, isRscRequest: boolean): boolean;
//#endregion