//#region src/server/html.d.ts
export declare function safeJsonStringify(data: unknown): string;
export declare function scriptSafeJsonStringify(data: unknown): string;
export declare function escapeHtmlAttr(value: string): string;
export declare function htmlTokenListContains(value: string | null, token: string): boolean;
export declare function createNonceAttribute(nonce?: string): string;
export declare function createInlineScriptTag(content: string, nonce?: string): string;
//#endregion