//#region src/server/rsc-render-stream.d.ts
export type RscRawRenderer = (model: unknown, options?: unknown) => ReadableStream<Uint8Array>;
export declare function createRscRenderer(render: RscRawRenderer): RscRawRenderer;
//#endregion