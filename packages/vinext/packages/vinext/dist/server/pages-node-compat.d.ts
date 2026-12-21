import { PagesBodyParseError } from "./pages-media-type.js";
import { RevalidateOptions } from "./pages-revalidate.js";
import { PagesPreviewData } from "./pages-preview.js";
import { Readable, Writable } from "node:stream";
//#region src/server/pages-node-compat.d.ts
export type PagesRequestQuery = Record<string, string | string[]>;
export type PagesReqResRequest = Readable & {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  query: PagesRequestQuery;
  body: unknown;
  cookies: Record<string, string>;
  preview?: true;
  draftMode?: true;
  previewData: PagesPreviewData | false;
};
type PagesReqResHeaderValue = string | number | boolean | string[];
type PagesReqResHeaders = {
  [key: string]: PagesReqResHeaderValue;
};
export type PagesReqResResponse = Writable & {
  statusCode: number;
  readonly headersSent: boolean;
  writeHead: (code: number, headers?: PagesReqResHeaders) => PagesReqResResponse;
  setHeader: (name: string, value: PagesReqResHeaderValue) => PagesReqResResponse;
  appendHeader: (name: string, value: string | readonly string[]) => PagesReqResResponse;
  getHeader: (name: string) => PagesReqResHeaderValue | undefined;
  status: (code: number) => PagesReqResResponse;
  json: (data: unknown) => void;
  send: (data: unknown) => void;
  redirect: (statusOrUrl: number | string, url?: string) => PagesReqResResponse;
  getHeaders: () => PagesReqResHeaders;
  setPreviewData: (data: object | string, options?: {
    maxAge?: number;
    path?: string;
  }) => PagesReqResResponse;
  clearPreviewData: (options?: {
    path?: string;
  }) => PagesReqResResponse;
  setDraftMode: (options?: {
    enable?: boolean;
  }) => PagesReqResResponse;
};
export type PagesApiReqResResponse = PagesReqResResponse & {
  revalidate: (urlPath: string, opts?: RevalidateOptions) => Promise<void>;
};
type PagesRequestCookiesCarrier = {
  headers: {
    cookie?: string | string[] | null | undefined;
  };
  cookies?: unknown;
};
type CreatePagesReqResOptions = {
  body: unknown;
  initialResponseHeaders?: Headers;
  query: PagesRequestQuery;
  request: Request;
  url: string;
};
type CreatePagesApiReqResOptions = CreatePagesReqResOptions & {
  allowedRevalidateHeaderKeys?: readonly string[];
  trustedRevalidateOrigin?: string;
};
type CreatePagesReqResResult<Res extends PagesReqResResponse = PagesReqResResponse> = {
  req: PagesReqResRequest;
  res: Res;
  responsePromise: Promise<Response>;
};
/**
 * Read and parse a Pages Router API request body for the Workers/prod path.
 *
 * `maxBytes` defaults to the 1 MB Next.js default but may be overridden by
 * `export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }` on
 * the route module. Handlers that opt out entirely (`bodyParser: false`)
 * MUST skip this function so the body stream stays intact for user code.
 *
 * @see https://nextjs.org/docs/pages/building-your-application/routing/api-routes#custom-config
 */
export declare function parsePagesApiBody(request: Request, maxBytes?: number): Promise<unknown>;
export declare function attachPagesRequestCookies(req: PagesRequestCookiesCarrier): void;
export declare function attachPagesPreviewApi(req: PagesReqResRequest, res: PagesReqResResponse): void;
/**
 * Marks a Pages API Response whose body was still being written when the
 * handler settled (streaming/piping), so Node adapters forward it as a stream.
 * Buffering a live stream would defer delivery until the source closes and
 * hold the whole body in memory. Complete bodies (`res.json`, `res.send`,
 * `res.end(data)`) are not marked and keep the buffered path, which preserves
 * Content-Length.
 */
export declare function markVinextStreamedApiResponse(response: Response): void;
export declare function isVinextStreamedApiResponse(response: Response): boolean;
export declare function createPagesReqRes(options: CreatePagesReqResOptions): CreatePagesReqResResult;
/**
 * Create the req/res pair for a Pages API route. Only API responses get
 * `res.revalidate()`: Next.js attaches it in apiResolver
 * (`packages/next/src/server/api-utils/node/api-resolver.ts`), so a page's
 * getServerSideProps `res` never carries the revalidation secret.
 */
export declare function createPagesApiReqRes(options: CreatePagesApiReqResOptions): CreatePagesReqResResult<PagesApiReqResResponse>;
//#endregion
export { PagesBodyParseError as PagesApiBodyParseError };