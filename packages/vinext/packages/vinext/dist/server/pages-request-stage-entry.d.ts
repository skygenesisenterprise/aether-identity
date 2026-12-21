import { VinextRequestStageContext } from "./multi-stage.js";
import { ExecutionContextLike } from "../shims/request-context.js";
import { DispatchWorkerResponseStage, WorkerResponseStageProps } from "./worker-stages.js";
//#region src/server/pages-request-stage-entry.d.ts
type AssetFetcher = {
  fetch(request: Request): Promise<Response> | Response;
};
export type PagesWorkerEnv = {
  ASSETS?: AssetFetcher;
} & Record<string, unknown>;
export type PagesWorkerExecutionContext = {
  waitUntil?(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
  cache?: unknown;
} & VinextRequestStageContext;
export type PagesLocalResponseStage = (request: Request, env: PagesWorkerEnv | undefined, ctx: ExecutionContextLike, props: WorkerResponseStageProps) => Promise<Response>;
export declare const pagesRequestStageBuildId: string | null;
export declare const pagesRequestStagePrerenderSecret: string | null;
/**
 * Whether the request stage serves this request as a client build file
 * outside `_next/static`. Such responses resolve no route, so the Worker
 * keeps their ASSETS cache policy out of route cacheability admission.
 */
export declare function isPagesClientBuildFileRequest(request: Request, env: PagesWorkerEnv | undefined, ctx: PagesWorkerExecutionContext | undefined): boolean;
/** Run the request-time stage with a host-owned response dispatcher. */
export declare function handleRequestStage(request: Request, env: PagesWorkerEnv | undefined, ctx: PagesWorkerExecutionContext | undefined, dispatchResponseStage: DispatchWorkerResponseStage): Promise<Response>;
/** Preserve the direct single-entry Worker path without retaining it in request-only builds. */
export declare function handleRequestStageLocally(request: Request, env: PagesWorkerEnv | undefined, ctx: PagesWorkerExecutionContext | undefined, dispatchResponseStage: PagesLocalResponseStage): Promise<Response>;
//#endregion