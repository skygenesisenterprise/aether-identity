//#region src/build/server-entry.d.ts
/** Pages builds emit entry.js in Node or index.js when the host owns the Worker entry. */
export declare function resolveBuiltPagesEntryPath(serverDir: string): string;
/** Resolve the built App handler even when a deployment host owns index.js. */
export declare function resolveBuiltRscEntryPath(serverDir: string): string;
//#endregion