import { AppPageParams } from "./app-page-boundary.js";
//#region src/server/app-page-navigation-params.d.ts
export type AppPageNavigationParamSlot = {
  __loadDefault?: unknown;
  __loadPage?: unknown;
  default?: unknown;
  page?: unknown;
  slotPatternParts?: readonly string[] | null;
  slotParamNames?: readonly string[] | null;
};
type AppPageNavigationParamRoute = {
  params?: readonly string[] | null;
  slots?: Readonly<Record<string, AppPageNavigationParamSlot>> | null;
};
type AppPageNavigationParamInterceptOptions = {
  interceptPage?: unknown;
  interceptParams?: AppPageParams | null;
  interceptSlotKey?: string | null;
};
export declare function resolveSlotParamOverrides(route: AppPageNavigationParamRoute, routePath: string): Readonly<Record<string, AppPageParams>> | null;
export declare function resolveAppPageNavigationParams(route: AppPageNavigationParamRoute, routeParams: AppPageParams, routePath: string, opts?: AppPageNavigationParamInterceptOptions | null): AppPageParams;
//#endregion