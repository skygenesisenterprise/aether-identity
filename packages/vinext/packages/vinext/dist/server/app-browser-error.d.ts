//#region src/server/app-browser-error.d.ts
type VinextHydrateRootErrorInfo = {
  componentStack?: string;
  errorBoundary?: unknown;
};
type HydrateRootErrorHandler = (error: unknown, errorInfo: VinextHydrateRootErrorInfo) => void;
export declare function createOnUncaughtError(options?: {
  coerceToError?: boolean;
}): HydrateRootErrorHandler;
export declare function createProdOnCaughtError(onImplicitRootError: HydrateRootErrorHandler): HydrateRootErrorHandler;
export declare function createDevOnCaughtError(onCaughtError: HydrateRootErrorHandler, onImplicitRootError: HydrateRootErrorHandler, onRootErrorBoundaryCatch?: () => void): HydrateRootErrorHandler;
export declare function createProdOnRecoverableError(onReportedError: () => void): (error: unknown) => void;
//#endregion