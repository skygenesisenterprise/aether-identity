import React, { ComponentType } from "react";
import { DynamicOptions, DynamicOptionsLoadingProps, LoadableComponent, LoadableFn, LoadableGeneratedOptions, LoadableOptions, Loader, LoaderComponent, LoaderMap } from "@vinext/types/next/upstream/dynamic";
//#region src/shims/dynamic.d.ts
type DynamicInput<P> = DynamicOptions<P> | Loader<P>;
/**
 * Retained for the Pages Router render pipeline, which calls this before
 * rendering. Dynamic imports now use React.lazy, so there is no
 * separate preload work to await.
 */
export declare function flushPreloads(): Promise<void[]>;
declare function dynamic<P = {}>(dynamicInput: DynamicInput<P>, options?: DynamicOptions<P>): ComponentType<P>;
export declare function noSSR<P = {}>(LoadableInitializer: LoadableFn<P>, loadableOptions: DynamicOptions<P>): React.ComponentType<P>;
//#endregion
export { type DynamicOptions, type DynamicOptionsLoadingProps, type LoadableComponent, type LoadableFn, type LoadableGeneratedOptions, type LoadableOptions, type Loader, type LoaderComponent, type LoaderMap, dynamic as default };