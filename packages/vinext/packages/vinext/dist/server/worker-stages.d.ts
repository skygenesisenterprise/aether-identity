import { VinextResponseStageCacheability, VinextResponseStageDispatchOptions, VinextResponseStageTransport } from "./multi-stage.js";
import { PagesRenderOptions } from "./pages-request-pipeline.js";
//#region src/server/worker-stages.d.ts
export declare const PAGES_RESPONSE_STAGE_PROTOCOL_VERSION = 6;
export declare const PAGES_RESPONSE_STAGE_POLICY_OWNER_HEADER = "x-vinext-pages-response-stage-policy-owner";
export type PagesResponseStagePolicyOwner = "request-time" | "static";
type PagesResponseStageEnvelope = {
  buildId: string | null;
  cacheability: VinextResponseStageCacheability;
  protocolVersion: typeof PAGES_RESPONSE_STAGE_PROTOCOL_VERSION;
  /** Host is explicit because multi-tenant/domain-i18n renders vary by it. */
  requestHost: string;
  /** Complete response-header snapshot installed before Pages user code runs. */
  stagedHeaders: Array<[string, string]> | null;
};
/** Serializable Pages page render delegated to a cacheable Worker stage. */
export type PagesPageResponseStageProps = PagesResponseStageEnvelope & {
  kind: "pages-page";
  renderOptions: PagesRenderOptions | null;
  resolvedUrl: string;
  /**
   * The shared cache entry answers every host, as Next.js keys a static page
   * by its path, so a getInitialProps render of a page without
   * getStaticProps, which reads the request, is not stored.
   */
  sharedAcrossHosts: boolean;
};
/** Serializable Pages API dispatch delegated to a cacheable Worker stage. */
type PagesApiResponseStageProps = PagesResponseStageEnvelope & {
  apiUrl: string;
  kind: "pages-api";
};
/** Authenticated staged-worker path discovery delegated outside the shared cache. */
type PagesPrerenderDiscoveryStageProps = PagesResponseStageEnvelope & {
  kind: "pages-prerender-discovery";
};
/** Serializable description of work delegated to a cacheable Worker stage. */
export type WorkerResponseStageProps = PagesApiResponseStageProps | PagesPageResponseStageProps | PagesPrerenderDiscoveryStageProps;
/**
 * Host-owned transport for invoking a response stage.
 *
 * Core request pipelines decide what may be shared and provide the complete
 * serialized render identity here. Response-only middleware/config state is
 * carried in the props so Pages user code observes the same pre-handler
 * response as Next.js.
 */
export type DispatchWorkerResponseStage = VinextResponseStageTransport<WorkerResponseStageProps>;
type PagesPageResponseStageCacheIdentity = NonNullable<VinextResponseStageDispatchOptions["cacheIdentity"]>;
/**
 * Build the cache identity of a shared Pages page dispatch: the dispatched
 * request and props under `origin`, so every host that names it shares one
 * entry.
 */
export declare function createSharedPagesPageCacheIdentity(request: Request, props: PagesPageResponseStageProps, origin: string): PagesPageResponseStageCacheIdentity;
export declare function isPagesResponseStageProps(value: unknown): value is WorkerResponseStageProps;
//#endregion