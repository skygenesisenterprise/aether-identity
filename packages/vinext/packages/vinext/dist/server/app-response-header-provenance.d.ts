//#region src/server/app-response-header-provenance.d.ts
/** Mark response headers whose Link value was emitted by the App page renderer. */
export declare function markFrameworkLinkHeaders(headers: Headers, linkHeader: string | string[] | null | undefined): void;
/** Whether the response carries renderer-owned Link values that config may prepend to. */
export declare function hasFrameworkLinkHeaders(headers: Headers): boolean;
/** The renderer-owned part of the response's Link header, without middleware's. */
export declare function getFrameworkLinkHeader(headers: Headers): string | null;
/** Mark Link values returned by an Edge route handler after config and middleware. */
export declare function markEdgeRouteHandlerLinkHeaders(headers: Headers, linkHeader: string | null | undefined): void;
/** Whether config must precede a later framework or Edge-handler Link value. */
export declare function hasPostConfigLinkHeaders(headers: Headers): boolean;
/** Preserve Link provenance when a response wrapper reconstructs a Response. */
export declare function copyLinkHeaderProvenance(source: Headers, target: Headers): void;
/** Serialize otherwise process-local Link provenance across a response-stage transport. */
export declare function serializeResponseStageLinkProvenance(response: Response): Response;
/** Consume transported Link provenance before applying outer config and middleware. */
export declare function consumeResponseStageLinkProvenance(response: Response): {
  appendToPostConfigLink: boolean;
  response: Response;
};
//#endregion