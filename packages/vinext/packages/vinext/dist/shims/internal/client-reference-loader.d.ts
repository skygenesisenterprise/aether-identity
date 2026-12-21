//#region src/shims/internal/client-reference-loader.d.ts
type ClientReferenceExports = Record<string, unknown>;
export declare function registerClientReference(key: string, exports: ClientReferenceExports): void;
/** What @vitejs/plugin-rsc/browser calls as `clientReferences.default[key]()`. */
export declare const clientReferences: Record<string, () => Promise<ClientReferenceExports>>;
//#endregion