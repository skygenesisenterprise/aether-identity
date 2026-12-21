import { HistoryUpdateMode } from "./app-browser-navigation-controller.js";
//#region src/server/app-browser-mpa-navigation.d.ts
export type AppBrowserMpaNavigationWindow = {
  document?: Pick<Document, "visibilityState">;
  location: Pick<Location, "assign" | "replace">;
  requestAnimationFrame?: (callback: FrameRequestCallback) => unknown;
  setTimeout(callback: () => void, timeout: number): unknown;
};
export declare function hasPendingAppRouterPageRedirect(targetDocument: unknown): boolean;
export declare class AppBrowserMpaNavigationScheduler {
  #private;
  reset(): void;
  navigate(targetWindow: AppBrowserMpaNavigationWindow, href: string, historyUpdateMode: HistoryUpdateMode): void;
}
//#endregion