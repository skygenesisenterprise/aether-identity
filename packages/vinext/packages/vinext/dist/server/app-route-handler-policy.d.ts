import { isPossibleAppRouteActionRequest } from "./app-action-request.js";
import { RouteHandlerHttpMethod, RouteHandlerModule } from "./app-route-handler-runtime.js";
//#region src/server/app-route-handler-policy.d.ts
export type AppRouteHandlerModule = {
  dynamic?: string;
  dynamicParams?: unknown;
  fetchCache?: unknown;
  generateStaticParams?: unknown;
  revalidate?: unknown;
  runtime?: string;
} & RouteHandlerModule;
type AppRouteHandlerFunction = (...args: unknown[]) => unknown;
type ResolvedAppRouteHandlerMethod = {
  allowHeaderForOptions: string;
  exportedMethods: RouteHandlerHttpMethod[];
  handlerFn: AppRouteHandlerFunction | undefined;
  isAutoHead: boolean;
  shouldAutoRespondToOptions: boolean;
};
type AppRouteHandlerCacheReadOptions = {
  dynamicConfig?: string;
  handlerFn: unknown;
  isAutoHead: boolean;
  isKnownDynamic: boolean;
  isDraftMode?: boolean;
  isProduction: boolean;
  method: string;
  revalidateSeconds: number | null;
};
type AppRouteHandlerResponseCacheOptions = {
  dynamicConfig?: string;
  dynamicUsedInHandler: boolean;
  hasExplicitCacheablePolicy?: boolean;
  handlerSetCachePolicy: boolean;
  isAutoHead: boolean;
  isDraftMode?: boolean;
  isProduction: boolean;
  method: string;
  revalidateSeconds: number | null;
  requiresCompletedResponseAdmission?: boolean;
};
type AppRouteHandlerSpecialError = {
  kind: "redirect";
  location: string;
  statusCode: number;
} | {
  kind: "status";
  statusCode: number;
};
type AppRouteHandlerSpecialErrorOptions = {
  isAction: boolean;
};
export declare function getAppRouteHandlerRevalidateSeconds(handler: Pick<AppRouteHandlerModule, "dynamic" | "generateStaticParams" | "revalidate">): number | null;
export declare function hasAppRouteHandlerDefaultExport(handler: RouteHandlerModule): boolean;
/** Match Next.js methods that force an App Route out of static generation. */
export declare function hasNonStaticAppRouteHandlerMethods(handler: RouteHandlerModule): boolean;
/**
 * How a dynamic App Route admits params outside its `generateStaticParams`.
 * Next.js enforces `dynamicParams = false` through the route's prerender
 * manifest entry. Dev writes that entry from `generateStaticParams`.
 * A production build leaves out routes that bail out of static generation,
 * and lists a route without `generateStaticParams` only when it is static.
 * Edge routes never prerender, so they have no entry.
 *
 * Non-static methods bail out only while a generated path prerenders, so
 * Next.js still lists such a route when its generator returns no params.
 * vinext doesn't run the generator per request to find that case: as soon
 * as it lists one param, Next.js serves every param too.
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/index.ts
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/templates/app-route.ts
 */
export declare function resolveAppRouteHandlerStaticParamsEnforcement(handler: AppRouteHandlerModule, isProduction: boolean): "enforce" | "skip";
export declare function resolveAppRouteHandlerMethod(handler: AppRouteHandlerModule, method: string): ResolvedAppRouteHandlerMethod;
export declare function shouldReadAppRouteHandlerCache(options: AppRouteHandlerCacheReadOptions): boolean;
export declare function shouldApplyAppRouteHandlerRevalidateHeader(options: Omit<AppRouteHandlerResponseCacheOptions, "dynamicConfig" | "isProduction">): boolean;
/**
 * Next.js consumes the full body before completing static generation for an
 * App Route. Keep that completion boundary for every response that can still
 * receive a public framework cache policy, including
 * `revalidate = false` (represented by Infinity).
 */
export declare function shouldCompleteAppRouteHandlerResponse(options: AppRouteHandlerResponseCacheOptions): boolean;
export declare function shouldWriteAppRouteHandlerCache(options: AppRouteHandlerResponseCacheOptions): boolean;
export declare function resolveAppRouteHandlerSpecialError(error: unknown, options?: AppRouteHandlerSpecialErrorOptions): AppRouteHandlerSpecialError | null;
//#endregion
export { isPossibleAppRouteActionRequest };