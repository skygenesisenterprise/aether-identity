import { FrameworkTracingIntegration } from "./framework-tracer.js";
//#region src/server/workers-tracing.d.ts
export type WorkersTracingException = string | {
  code: string | number;
  name?: string;
  message?: string;
  stack?: string;
} | {
  code?: string | number;
  name: string;
  message?: string;
  stack?: string;
} | {
  code?: string | number;
  name?: string;
  message: string;
  stack?: string;
};
export type WorkersTracingSpan = {
  readonly isTraced: boolean;
  recordException?(exception: WorkersTracingException): void;
  setAttribute(key: string, value: boolean | number | string): void;
  setStatus?(status: {
    code: "error";
    message?: string;
  }): void;
  updateName?(name: string): void;
};
export type WorkersTracing = {
  enterSpan<T>(name: string, callback: (span: WorkersTracingSpan) => T): T;
  getActiveSpan?(): WorkersTracingSpan | undefined;
};
export declare function createWorkersTracingIntegration(tracing: WorkersTracing): FrameworkTracingIntegration;
//#endregion