import { AppRoute } from "../routing/app-route-graph.js";
import { Plugin } from "vite";
//#region src/plugins/rsc-client-reference-loaders.d.ts
/** Prefixes the module that registers one client reference outside every group. */
export declare const RESOLVED_CLIENT_REFERENCE_MODULE_PREFIX = "\0virtual:vinext-client-reference-module/";
export declare const RESOLVED_CLIENT_REFERENCE_CHUNKS_ID = "\0virtual:vinext-client-reference-chunks";
export type RscClientReferenceRouteOptions = {
  /** Maps route file paths to the module ids used by the RSC module graph. */
  canonicalizeModuleId: (id: string) => string;
  /** App Router routes of the current build, or null outside App Router builds. */
  getRoutes: () => readonly AppRoute[] | null;
  /**
   * Files any route's render can show: global-error, and the root boundaries
   * that routes without their own not-found, forbidden or unauthorized use.
   */
  getAlwaysRenderedFiles: () => readonly string[];
  /**
   * The files a render without a route (a route-miss 404) shows: the root
   * layouts and boundaries, and global-not-found.
   */
  getRoutelessFiles: () => readonly string[];
  /** Route-independent roots such as global-error and global-not-found. */
  getSharedRoots: () => readonly string[];
};
export type RscClientReferenceGroupingOptions = {
  /** Modules that live in chunks every page loads anyway (React, vinext runtime). */
  isAlwaysLoadedClientModule: (id: string) => boolean;
  /** vinext's own client chunk groups. Any other chunk group disables grouping. */
  ownClientChunkGroups: ReadonlySet<unknown>;
};
/**
 * Replaces @vitejs/plugin-rsc's client-reference facades with per-reference
 * loaders. With `routes`, the SSR build also exports the client references
 * each App Router route preloads. With `grouping`, production client builds
 * additionally load references that the same App Router routes reach through
 * one shared route group module (see build/client-reference-groups.ts), so a
 * page fetches one chunk per route group instead of one per `"use client"`
 * module.
 */
export declare function createRscClientReferenceLoadersPlugin(options?: {
  routes?: RscClientReferenceRouteOptions;
  grouping?: RscClientReferenceGroupingOptions;
  /**
   * Receives the client build's client reference modules: each resolved
   * module id with the keys of the references it registers.
   */
  onClientReferenceModules?: (modules: ReadonlyMap<string, readonly string[]>) => void;
}): Plugin;
/**
 * Exports a null preload plan from the client-references virtual module when
 * the app registers @vitejs/plugin-rsc itself (`rsc: false`), where vinext
 * doesn't add the loaders plugin above. The App Router SSR entry imports the
 * plan, and null makes it preload every client reference.
 */
export declare function createRouteClientReferencesFallbackPlugin(): Plugin;
//#endregion