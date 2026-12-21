//#region src/cache/browser-cache-policy.d.ts
export type SharedResponseStage = {
  headers: Headers;
};
export declare const SHARED_RESPONSE_STAGE_HEADER = "x-vinext-cloudflare-shared-response-stage";
export declare function finalizeGatewayResponse(response: Response, sharedResponses: Map<string, SharedResponseStage>, cacheStatusHeader?: string): Response;
//#endregion