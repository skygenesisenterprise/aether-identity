import { AppElementsInterception } from "./app-elements-wire.js";
import "./app-elements.js";
//#region src/server/app-page-render-identity.d.ts
type AppPageRenderIdentityInput = {
  displayPathname: string;
  matchedRoutePathname?: string;
  targetMatchedPathname?: string;
  interceptionContext?: string | null;
  interceptSourceMatchedUrl?: string | null;
  interceptSlotId?: string | null;
};
export type AppPageRenderIdentity = {
  displayPathname: string;
  interception: AppElementsInterception | null;
  interceptionContext: string | null;
  matchedRoutePathname: string;
  pageId: string;
  routeId: string;
  targetMatchedPathname: string;
};
export declare function createAppPageRenderIdentity(input: AppPageRenderIdentityInput): AppPageRenderIdentity;
//#endregion