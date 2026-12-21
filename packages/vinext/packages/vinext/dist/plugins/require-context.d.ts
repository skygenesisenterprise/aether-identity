import { Plugin } from "vite";
//#region src/plugins/require-context.d.ts
export declare function createRequireContextPlugin(): Plugin;
export declare function _mayContainRequireContextCall(code: string): boolean;
//#endregion