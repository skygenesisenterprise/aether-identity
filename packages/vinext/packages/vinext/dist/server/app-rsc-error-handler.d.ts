//#region src/server/app-rsc-error-handler.d.ts
type ReportRequestError = (error: unknown, requestInfo: {
  path: string;
  method: string;
  headers: Record<string, string>;
}, errorContext: {
  routerKind: "App Router";
  routePath: string;
  routeType: "render" | "action";
  renderSource?: "react-server-components" | "react-server-components-payload" | "server-rendering";
  revalidateReason: "on-demand" | "stale" | undefined;
}) => void | Promise<void>;
export type AppRenderErrorContextOverrides = {
  renderSource?: "react-server-components" | "react-server-components-payload" | "server-rendering";
  revalidateReason?: "on-demand" | "stale";
  routeType?: "render" | "action";
};
/**
 * Build a per-request RSC error handler that extracts request metadata from
 * the incoming Web `Request`, wires it into a `createRscOnErrorHandler` call,
 * and binds the configured `reportRequestError` reporter.
 *
 * Takes all deps explicitly. The only module-level state is the set of errors
 * each request already logged, keyed weakly by its `Request`.
 */
export declare function createAppRscOnErrorHandler(reportRequestError: ReportRequestError, request: Request, pathname: string, routePath: string, overrides?: AppRenderErrorContextOverrides): (error: unknown) => string | undefined;
//#endregion