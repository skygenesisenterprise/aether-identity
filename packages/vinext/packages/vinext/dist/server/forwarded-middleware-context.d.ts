//#region src/server/forwarded-middleware-context.d.ts
export declare function sealForwardedMiddlewareContext(key: string, context: string): string;
/** Returns the forwarded context JSON, or null unless it carries `key`. */
export declare function openForwardedMiddlewareContext(value: string | null, key: string | null | undefined): string | null;
//#endregion