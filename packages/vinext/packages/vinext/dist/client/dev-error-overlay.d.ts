import { ReportedError, dismissOverlay } from "./dev-error-overlay-store.js";
import { InitialDevServerErrorPayload } from "../server/dev-initial-server-error.js";
//#region src/client/dev-error-overlay.d.ts
export declare const DEV_ERROR_OVERLAY_HOST_ID = "__vinext_dev_error_overlay_root";
export declare const DEV_ERROR_OVERLAY_MOUNT_ID = "__vinext_dev_error_overlay_mount";
export declare function installDevErrorOverlay(): void;
export declare function installReactRefreshErrorRecovery(): void;
export declare function reportRootErrorBoundaryCatch(): void;
export declare function selectUnreportedInitialDevServerErrors(payloads: readonly InitialDevServerErrorPayload[], reported: readonly ReportedError[], rootBoundaryCaught?: boolean): InitialDevServerErrorPayload[];
export declare function reportInitialDevServerErrors(): void;
type ViteHmrErrorPayload = {
  err?: ViteHmrError;
};
type ViteHmrError = {
  [name: string]: unknown;
  message?: unknown;
  frame?: unknown;
  plugin?: unknown;
};
type NormalizedViteHmrError = {
  message: string;
};
export declare function installViteHmrErrorHandler(hot: unknown): void;
export declare function normalizeViteHmrError(payload: ViteHmrErrorPayload): NormalizedViteHmrError;
export declare function devOnCaughtError(error: unknown, errorInfo: {
  componentStack?: string;
  errorBoundary?: unknown;
}): void;
export declare function devOnUncaughtError(error: unknown, errorInfo: {
  componentStack?: string;
  errorBoundary?: unknown;
}): void;
export declare function createDevErrorOverlayMountNode(ownerDocument: Document): HTMLElement;
type FrameLocation = {
  file?: string;
  line?: string;
  col?: string;
};
type ClipboardStackFrame = {
  fn: string;
  file?: string;
  displayFile?: string;
  line?: string;
  col?: string;
  ignored?: boolean;
};
type ClipboardErrorInfo = Pick<ReportedError, "source" | "message"> & Partial<Pick<ReportedError, "projectRoot" | "codeFrame" | "componentStack">>;
export declare function formatOverlayDisplayFile(file: string, projectRoot?: string): string;
export declare function formatErrorInfoForClipboard(error: ClipboardErrorInfo, frames: readonly ClipboardStackFrame[]): string;
export declare function formatViteOpenInEditorFile(frame: FrameLocation): string | null;
export declare function createViteOpenInEditorUrl(file: string, baseUrl?: string): string;
//#endregion
export { dismissOverlay };