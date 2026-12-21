import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
//#region src/server/app-mounted-layouts.d.ts
export declare function hashMountedLayoutIdentity(identity: string): string;
export declare function parseMountedLayoutsHeader(value: string | null): ReadonlySet<string> | null;
/**
 * The header for the outermost layouts a client state holds. Only that prefix
 * can be left out of a render, as a layout below one that re-renders renders
 * inside it.
 */
export declare function createMountedLayoutsHeader(elements: AppElements, layoutIds: readonly string[]): string | null;
/**
 * Whether a client state still holds, unchanged, every layout a payload left
 * out. A navigation that started from another state, or a payload stored for
 * another client, can name layouts this one doesn't hold.
 */
export declare function holdsSkippedLayouts(current: {
  elements: AppElements;
  layoutIds: readonly string[];
}, next: AppElements): boolean;
//#endregion