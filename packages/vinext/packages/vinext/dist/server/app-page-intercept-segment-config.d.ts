import { FetchCacheMode } from "../shims/fetch-cache-state.js";
import "../shims/fetch-cache.js";
//#region src/server/app-page-intercept-segment-config.d.ts
type SegmentModule = Record<string, unknown>;
type AppPageInterceptSegmentConfigSlot = {
  configLayouts?: readonly (SegmentModule | null | undefined)[] | null;
  configLayoutTreePositions?: readonly number[] | null;
  default?: SegmentModule | null;
  layout?: SegmentModule | null;
  layoutIndex?: number;
  name?: string;
  ownerTreePosition?: number | null;
  page?: SegmentModule | null;
  routeSegments?: readonly string[] | null;
};
/** The parts of the route an interception renders under that its config reads. */
export type AppPageInterceptSegmentConfigRoute = {
  layouts?: readonly (SegmentModule | null | undefined)[];
  layoutTreePositions?: readonly number[];
  routeSegments?: readonly string[];
  slots?: Readonly<Record<string, AppPageInterceptSegmentConfigSlot>> | null;
};
/** The parts of the interception's options its config reads. */
export type AppPageInterceptSegmentConfigOptions = {
  interceptBranchSegments?: readonly string[] | null;
  interceptLayoutSegments?: readonly (readonly string[])[] | null;
  interceptLayouts?: readonly unknown[] | null;
  interceptPage?: unknown;
  interceptSlotKey: string;
  interceptSourcePageSegments?: readonly string[] | null;
};
export type AppPageInterceptSegmentConfig = {
  dynamicConfig: string | undefined;
  dynamicStaleTimeSeconds: number | undefined;
  fetchCacheMode: FetchCacheMode | null;
  /** Whether any segment of the interception exports `generateStaticParams`. */
  hasAnyGenerateStaticParams: boolean;
  /** Whether one sits at or below the interception's last dynamic segment. */
  hasGenerateStaticParams: boolean;
  /** Whether the interception's own segments choose the edge runtime. */
  isEdgeRuntime: boolean;
  isStaticEligible: boolean;
  isStaticGenerationEdgeRuntime: boolean;
  revalidateSeconds: number | null;
};
/**
 * Next.js renders an interception as its own route, whose loader tree holds
 * the owner's layouts and the intercepting page, never the source's page, so
 * its segment config comes from those modules alone. A sibling intercept's
 * branch takes the children position below its owner folder; a slot
 * intercept's branch takes its slot, beside the other slots of the owner's
 * layouts, and children renders the owner's default.
 */
export declare function resolveAppPageInterceptSegmentConfig(route: AppPageInterceptSegmentConfigRoute, interceptOpts: AppPageInterceptSegmentConfigOptions): AppPageInterceptSegmentConfig;
//#endregion