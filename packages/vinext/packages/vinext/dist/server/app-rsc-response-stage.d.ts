import { VinextResponseStageDispatchOptions } from "./multi-stage.js";
import { AppWorkerResponseStageProps } from "./app-worker-stages.js";
import { AppRscHandlerRoute, CreateAppRscHandlerOptions } from "./app-rsc-handler.js";
//#region src/server/app-rsc-response-stage.d.ts
export declare function renderAppWorkerResponseStage<TRoute extends AppRscHandlerRoute>(options: CreateAppRscHandlerOptions<TRoute>, rawRequest: Request, ctx: unknown, props: AppWorkerResponseStageProps, stageOptions?: VinextResponseStageDispatchOptions): Promise<Response>;
//#endregion