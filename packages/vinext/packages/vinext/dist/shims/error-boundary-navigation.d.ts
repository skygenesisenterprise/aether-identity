import { AppRouterInstance } from "./internal/app-router-context.js";
//#region src/shims/error-boundary-navigation.d.ts
export declare function useErrorBoundaryPathname(): string;
export declare function useErrorBoundaryRouter(): AppRouterInstance;
/**
 * Whether following a redirect() would refetch the URL the browser is at,
 * which renders the same redirect again. As in the navigation planner, only the
 * exact URL refreshes the page; any hash change, including removing the
 * current hash, only scrolls.
 */
export declare function isRedirectToCurrentUrl(redirect: string): boolean;
//#endregion