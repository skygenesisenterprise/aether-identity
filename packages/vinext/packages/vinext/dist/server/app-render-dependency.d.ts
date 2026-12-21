import { ComponentType, ReactNode } from "react";
//#region src/server/app-render-dependency.d.ts
export type AppRenderDependency = {
  promise: Promise<void>;
  release: () => void;
};
export type AppPageRenderDependency = AppRenderDependency & {
  resultDependencies: readonly AppRenderDependency[];
  setResultDependencies: (dependencies: readonly AppRenderDependency[]) => void;
};
/** Whether `component` is a "use client" export seen from the RSC environment. */
export declare function isAppClientReference(component: unknown): boolean;
export declare function isReactOwnedAppComponent(component: unknown): boolean;
/**
 * `mapError` replaces an error thrown by a CSS-wrapped export's inner
 * component, which renders after this call returns. The caller maps the
 * errors this call throws or rejects with.
 */
export declare function invokeAppComponent(component: ComponentType<Record<string, unknown>>, props: Readonly<Record<string, unknown>>, mapError?: (error: unknown) => unknown): ReactNode | Promise<ReactNode>;
/**
 * Reports how a component's own render ended: `failure` holds what it threw
 * or rejected with, after `mapError`. A suspension isn't an end, as React
 * renders the component again.
 */
export type AppComponentSettledCallback = (failure?: {
  error: unknown;
}) => void;
/**
 * `invokeAppComponent()`, with every error the component throws or rejects
 * with replaced by `mapError(error)`, including its CSS-wrapped inner one's.
 * `onSettled` hears once how the component, or that inner one, ended.
 */
export declare function invokeAppComponentMappingErrors(component: ComponentType<Record<string, unknown>>, props: Readonly<Record<string, unknown>>, mapError: (error: unknown) => unknown, onSettled?: AppComponentSettledCallback): ReactNode | Promise<ReactNode>;
export declare function createAppRenderDependency(): AppRenderDependency;
export declare function createAppPageRenderDependency(): AppPageRenderDependency;
export declare function isAppRenderSuspension(error: unknown): boolean;
export declare function renderAfterAppDependencies(children: ReactNode, dependencies: readonly AppRenderDependency[]): ReactNode;
export declare function renderAppComponentWithDependencyBarrier(component: ComponentType<Record<string, unknown>>, props: Readonly<Record<string, unknown>>, dependency: AppRenderDependency, mapError?: (error: unknown) => unknown, onSettled?: AppComponentSettledCallback): ReactNode;
//#endregion