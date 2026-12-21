import { MiddlewareResponseMergeOptions } from "./middleware-response-headers.js";
//#region src/server/app-route-handler-middleware-context.d.ts
export type RouteHandlerMiddlewareContext = {
  headers: Headers | null;
  status: number | null;
};
/** Apply request-stage middleware response metadata to a route-handler response. */
export declare function applyRouteHandlerMiddlewareContext(response: Response, middlewareContext: RouteHandlerMiddlewareContext, options?: MiddlewareResponseMergeOptions): Response;
//#endregion