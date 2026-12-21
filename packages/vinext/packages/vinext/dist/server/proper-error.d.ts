//#region src/server/proper-error.d.ts
/** Turn a thrown value into an Error, as Next.js does before reporting it. */
export declare function getProperError(error: unknown): Error;
//#endregion