//#region src/server/request-tracing.d.ts
type RequestTraceInput<T> = {
  callback: () => Promise<T>;
  /** Trace an intentional in-process request as a separate propagated request segment. */
  detached?: boolean;
  getStatus(result: T | undefined): number | undefined;
  headers: Headers;
  isRsc?: boolean;
  method: string;
  target: string;
};
export declare function setFrameworkRequestRoute(route: string | undefined, isRsc?: boolean): void;
/** Relabel a request that routing rejected after it recorded the matched route. */
export declare function replaceFrameworkRequestRoute(route: string): void;
/** Forget the recorded route when routing resumes after rejecting it. */
export declare function resetFrameworkRequestRoute(): void;
export declare function captureFrameworkRequestRoute<T>(callback: () => Promise<T>, onRoute?: (route: string | undefined) => void): Promise<{
  result: T;
  route: string | undefined;
}>;
export declare function attachFrameworkRequestRoute(response: Response, route: string | undefined): Response;
export declare function clearFrameworkRequestError(response: Response): Response;
export declare function attachFrameworkRequestError(response: Response, error: unknown): Response;
export declare function consumeFrameworkRequestRoute(response: Response): Response;
export declare function traceFrameworkRequest<T>(input: RequestTraceInput<T>): Promise<T>;
//#endregion