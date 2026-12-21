import { CdnAppPageDocument } from "vinext/shims/cdn-cache";
import { WorkersResponseStore } from "@cloudflare/workers-response-store";
import { CacheHandler, CacheHandlerValue, IncrementalCacheValue } from "vinext/shims/cache";
//#region src/cache/response-store-data.runtime.d.ts
export type ResponseStoreInvocationCapture = {
  admittedResponse?: Promise<Response>;
  /** Store the page's document beside an App page RSC response. */
  captureDocument?: boolean;
  captureRscData?: boolean;
  /** The page's document, set before admission completes the response. */
  document?: CdnAppPageDocument;
  /** The render matched the request's If-None-Match; the adapter sends the 304. */
  notModified?: boolean;
  rscData?: Promise<ArrayBuffer>;
  streamResponse?: boolean;
};
declare const DATA_REVALIDATOR_ID = "vinext:data";
declare const CACHE_FUNCTION_REVALIDATOR_ID = "vinext:cache-function";
/** Connect the generated Cloudflare worker entry to the configured data adapter. */
export declare function setResponseStore(store: WorkersResponseStore): void;
/** Associate data-cache writes with the response-stage invocation that produced them. */
export declare function runWithResponseStoreInvocation<T>(serialized: string, replayable: boolean, callback: () => T, capture?: ResponseStoreInvocationCapture): T;
/** Retain the RSC side stream only when the outer response-store invocation requested it. */
export declare function captureResponseStoreRscData(rscData: Promise<ArrayBuffer>): void;
/**
 * Retain the page's document only when the outer response-store invocation
 * requested it. Admission settles it before it completes the response.
 */
export declare function captureResponseStoreAppPageDocument(): ((document: CdnAppPageDocument | null) => void) | undefined;
/** A shared invocation stores the page, so its adapter sends the page's 304. */
export declare function deferResponseStoreNotModified(): boolean;
/** Stream the foreground body while retaining an independent admission branch. */
export declare function deferResponseStoreAdmission(response: Response, complete: (response: Response) => Promise<Response>): Response | null;
/** Keeps work a regeneration hands to waitUntil inside the regeneration. */
export declare function trackResponseStoreRegenerationWork(work: Promise<unknown>): void;
/** Re-render an invocation and return the exact rewritten data-cache entry. */
export declare function captureResponseStoreDataRegeneration(key: string, callback: () => Promise<void>): Promise<Response>;
export declare class WorkersResponseStoreCacheHandler implements CacheHandler {
  private readonly store;
  private readonly tagExpirations;
  /** The revision behind each entry returned stale by the Store, for the write refreshing it. */
  private readonly staleRevisions;
  constructor(store?: WorkersResponseStore);
  get(key: string, context?: Record<string, unknown>): Promise<CacheHandlerValue | null>;
  set(key: string, value: IncrementalCacheValue | null, context?: Record<string, unknown>): Promise<void>;
  private write;
  revalidateTag(tags: string | string[], durations?: {
    expire?: number;
  }): Promise<void>;
}
export default function createResponseStoreDataCacheAdapter(): CacheHandler;
//#endregion
export { CACHE_FUNCTION_REVALIDATOR_ID, DATA_REVALIDATOR_ID };