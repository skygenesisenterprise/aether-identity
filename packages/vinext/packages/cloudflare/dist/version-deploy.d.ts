import { parseWorkersDevUrl } from "./workers-dev-url.js";
import { DeployOptions } from "./deploy.js";
import { execFileSync, spawnSync } from "node:child_process";
//#region src/version-deploy.d.ts
export type WranglerVersionUploadResult = {
  versionId: string;
  previewUrl: string | null;
  workerName: string | null;
  output: string;
};
export type WranglerVersionDeployResult = {
  deployedUrl: string | null;
  output: string;
};
export type WranglerVersionTraffic = {
  versionId: string;
  percentage: number;
};
export type WranglerDeploymentStatus = {
  deploymentId: string | null;
  versions: WranglerVersionTraffic[];
  output: string;
};
type WranglerVersionArgs = {
  args: string[];
  env: string | undefined;
};
type CfVersionArgs = {
  args: string[];
  mode: string | undefined;
};
export declare function readBuildOutputWorkerName(root: string): string;
export declare function parseVersionId(output: string): string | null;
export declare function parseUploadedWorkerName(output: string): string | null;
export declare function parseWranglerVersionUploadOutput(output: string): WranglerVersionUploadResult;
export declare function buildWranglerVersionUploadArgs(options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose"> & {
  previewAlias?: string;
}): WranglerVersionArgs;
export declare function buildCfVersionUploadArgs(options: Pick<DeployOptions, "preview" | "env"> & {
  previewAlias?: string;
}): CfVersionArgs;
export declare function buildWranglerVersionDeployArgs(versionTraffic: readonly WranglerVersionTraffic[], options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">): WranglerVersionArgs;
export declare function buildWranglerDeploymentsStatusArgs(options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">): WranglerVersionArgs;
export declare function buildWranglerTriggersDeployArgs(options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">): WranglerVersionArgs;
export declare function parseWranglerDeploymentStatusOutput(output: string): WranglerDeploymentStatus;
/** The first entry is the deployment currently serving traffic. */
export declare function parseCfDeploymentStatusOutput(output: string): WranglerDeploymentStatus;
export declare function runCfDeploymentStatus(root: string, options: {
  name: string;
  env?: string;
  verbose?: boolean;
}, execute?: typeof spawnSync): WranglerDeploymentStatus;
export declare function runCfVersionDeploy(root: string, versionTraffic: readonly WranglerVersionTraffic[], options: {
  name: string;
  env?: string;
  verbose?: boolean;
}, _phase?: "stage" | "promote-warmed" | "promote-uploaded", execute?: typeof spawnSync): WranglerVersionDeployResult;
export declare function runCfTriggersDeploy(root: string, options: {
  env?: string;
  verbose?: boolean;
}, execute?: typeof spawnSync): WranglerVersionDeployResult;
export declare function runWranglerVersionUpload(root: string, options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose"> & {
  previewAlias?: string;
}, execute?: typeof execFileSync): WranglerVersionUploadResult;
export declare function runCfVersionUpload(root: string, options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose"> & {
  previewAlias?: string;
}, execute?: typeof spawnSync): WranglerVersionUploadResult;
export declare function runWranglerVersionDeploy(root: string, versionTraffic: readonly WranglerVersionTraffic[], options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">, phase?: "stage" | "promote-warmed" | "promote-uploaded", execute?: typeof execFileSync): WranglerVersionDeployResult;
export declare function runWranglerDeploymentStatus(root: string, options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">, execute?: typeof execFileSync): WranglerDeploymentStatus;
export declare function runWranglerTriggersDeploy(root: string, options: Pick<DeployOptions, "preview" | "env" | "name" | "config" | "verbose">, execute?: typeof execFileSync): WranglerVersionDeployResult;
//#endregion
export { parseWorkersDevUrl };