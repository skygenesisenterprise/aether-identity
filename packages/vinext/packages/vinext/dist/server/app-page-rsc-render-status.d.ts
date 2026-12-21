import { NavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { RootParams } from "../shims/root-params.js";
import { InitialNavigationCacheMetadata } from "./app-ssr-stream.js";
import { AppPageFontData, AppPageSsrHandler } from "./app-page-stream.js";
import { CdnAppPageDocument } from "../shims/cdn-cache.js";
//#region src/server/app-page-rsc-render-status.d.ts
/**
 * The status of a finished RSC render, as Next.js's static generation decides
 * it from the document's shell. A special error that rejects the shell sets
 * it. One inside a Suspense boundary leaves the render a 200.
 */
export type AppPageRscRenderStatus = {
  kind: "page";
  /** The page's document, when the resolver rendered one to store. */
  document?: CdnAppPageDocument;
} | {
  kind: "special-error";
  status: number;
  headers?: Record<string, string>;
} |
/**
 * A render not stored: another error rejected the shell, or
 * generateMetadata()'s special error, whose document an RSC miss can't write.
 */
{
  kind: "unstorable";
};
/** What the page's document renders with, as an HTML request renders it. */
type AppPageRscRenderDocumentOptions = {
  clientTraceMetadata?: readonly string[];
  /**
   * When the document's render is given up, as completed-response admission
   * gives up a body it hasn't captured by its deadline.
   */
  deadlineAt?: number;
  getFontData: () => AppPageFontData;
  getInitialNavigationCacheMetadata: () => InitialNavigationCacheMetadata;
  mirrorNextFlight: () => boolean;
  onSsrError: (error: unknown) => unknown;
  reactMaxHeadersLength?: number;
};
type CreateAppPageRscRenderStatusResolverOptions = {
  basePath?: string;
  capturedRscData: Promise<ArrayBuffer>;
  /**
   * Render the page's document from the payload, to be stored beside it.
   * Without it, only a render that threw a special error renders its shell.
   */
  document?: AppPageRscRenderDocumentOptions;
  getCapturedSpecialError: () => unknown;
  getCapturedSpecialErrors: (error: unknown) => readonly unknown[];
  isForceStatic: boolean;
  loadSsrHandler: () => Promise<AppPageSsrHandler>;
  navigationContext: NavigationContext | null;
  rootParams?: RootParams;
  routePattern: string;
};
/**
 * Resolve an RSC-only render's status once its Flight payload is complete.
 * Flight can't tell whether a special error sits inside a Suspense boundary, so
 * a render that threw one renders the document's shell from the same payload,
 * as Next.js's static generation renders HTML beside RSC. Its server
 * components don't run again. A render without a special error is a 200.
 *
 * With `document`, every render renders its document from the payload, as
 * Next.js keeps a page's document and RSC payload in one entry.
 */
export declare function createAppPageRscRenderStatusResolver(options: CreateAppPageRscRenderStatusResolverOptions): () => Promise<AppPageRscRenderStatus>;
/**
 * The status Next.js sends an RSC request for a render with this status. Its
 * payload carries a redirect, so a redirect is a 200 with its `location`.
 */
export declare function resolveAppPageRscResponseStatus(status: number): number;
//#endregion