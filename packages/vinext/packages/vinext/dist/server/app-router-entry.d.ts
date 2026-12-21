import { VinextRequestStageContext } from "./multi-stage.js";
import { ExecutionContextLike } from "../shims/request-context.js";
import { __ensureInstrumentation } from "virtual:vinext-rsc-entry";
//#region src/server/app-router-entry.d.ts
type WorkerAssetEnv = {
  ASSETS?: {
    fetch(request: Request): Promise<Response> | Response;
  };
};
declare const _default: {
  __ensureInstrumentation: typeof __ensureInstrumentation;
  fetch(request: Request, env?: WorkerAssetEnv, ctx?: ExecutionContextLike & VinextRequestStageContext): Promise<Response>;
};
//#endregion
export { _default as default };