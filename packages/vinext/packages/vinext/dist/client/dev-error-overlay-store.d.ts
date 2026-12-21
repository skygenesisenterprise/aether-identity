//#region src/client/dev-error-overlay-store.d.ts
export type Source = "server" | "vite" | "uncaught" | "caught" | "window-error" | "unhandledrejection";
export type ReportedError = {
  id: number;
  source: Source;
  name: string | undefined;
  message: string;
  stack: string | undefined;
  ignoredStackFrames: boolean[] | undefined;
  projectRoot: string | undefined;
  codeFrame: OverlayCodeFrame | undefined;
  componentStack: string | undefined;
};
export type OverlayCodeFrame = {
  file: string;
  line: number;
  column: number;
  methodName?: string;
  lines: OverlayCodeFrameLine[];
};
type OverlayCodeFrameLine = {
  line: number;
  text: string;
  isErrorLine: boolean;
};
export type OverlayState = {
  errors: ReportedError[];
  index: number;
  minimized: boolean;
};
export declare function subscribeOverlay(fn: () => void): () => void;
export declare function getOverlaySnapshot(): OverlayState;
export declare function reportToOverlay(error: Omit<ReportedError, "id">): number;
export declare function updateOverlayErrorStack(id: number, stack: string | undefined, ignoredStackFrames?: boolean[], codeFrame?: OverlayCodeFrame, projectRoot?: string): void;
export declare function dismissOverlay(): void;
export declare function setOverlayIndex(index: number): void;
export declare function minimizeOverlay(): void;
export declare function expandOverlay(): void;
//#endregion