//#region src/server/app-rsc-errors.d.ts
type RscRequestInfo = {
  path: string;
  method: string;
  headers: Record<string, string>;
};
type RscErrorContext = {
  routerKind: "App Router";
  routePath: string;
  routeType: "render" | "action";
  renderSource?: "react-server-components" | "react-server-components-payload" | "server-rendering";
  revalidateReason: "on-demand" | "stale" | undefined;
};
type RscErrorReporter = (error: unknown, requestInfo: RscRequestInfo, errorContext: RscErrorContext) => void;
type CreateRscOnErrorHandlerOptions = {
  attachDigest?: boolean;
  errorContext: RscErrorContext | null;
  /**
   * The errors this request already logged, shared by its handlers so an error
   * reaching more than one, such as in the RSC and then the SSR pass, is logged
   * once. Like Next.js, a digest alone does not mean an error was logged: user
   * code can set its own. Request-scoped, as a failed module evaluation throws
   * the same error on every request. Defaults to this handler's own.
   */
  loggedErrors?: WeakSet<object>;
  nodeEnv?: string;
  reportRequestError: RscErrorReporter;
  requestInfo: RscRequestInfo | null;
};
export declare function hasDigest(error: unknown): error is {
  digest: unknown;
};
/**
 * vinext's mirror of Next.js's `getDigestForWellKnownError`: returns the digest
 * string only when the error is a genuine control-flow signal — a redirect,
 * notFound/HTTP-access fallback, bail-out-to-client-side-rendering, or
 * dynamic-server-usage throw. Any other digest (e.g. a hashed digest stamped on
 * a real error, or an obfuscated digest transported from a nested boundary)
 * returns undefined so the caller still reports it as a real error. Mere
 * presence of a `digest` field is NOT enough — that conflation swallowed a class
 * of server render errors with no instrumentation/telemetry.
 */
export declare function getDigestForWellKnownError(error: unknown): string | undefined;
/**
 * djb2 hash matching Next.js's string-hash package for RSC error digests.
 */
export declare function errorDigest(input: string): string;
/**
 * The message React 19.3's production Flight client gives a Server Components
 * error in the browser (minified error #441). Sanitized errors that vinext
 * serializes itself, such as the error passed to app/global-error, use the
 * same text so they read the same as errors React reconstructs.
 */
export declare const PRODUCTION_SERVER_COMPONENTS_ERROR_MESSAGE = "Minified React error #441; visit https://react.dev/errors/441 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
export declare function sanitizeErrorForClient(error: unknown, nodeEnv?: "development" | "production" | "test"): unknown;
export declare function createRscOnErrorHandler(options: CreateRscOnErrorHandlerOptions): (error: unknown) => string | undefined;
//#endregion