import { actionOwnerRouteEntryIds } from "./action-owner-manifest.js";
import { Rollup } from "vite";
//#region src/build/client-reference-groups.d.ts
/**
 * Client references whose estimated group cost (see
 * {@link measureClientReferenceGroupCosts}) is larger than this many
 * transformed source bytes keep their own lazy chunk instead of joining a route
 * group. Grouping makes every member load with the group, so a heavy component
 * that a route can reach but rarely renders must not be pulled into that
 * route's startup bundle.
 */
export declare const CLIENT_REFERENCE_GROUP_MAX_COST_BYTES: number;
type ClientReferenceGroupRoute = Parameters<typeof actionOwnerRouteEntryIds>[0];
type ModuleGraphInfo = Pick<Rollup.ModuleInfo, "dynamicallyImportedIds" | "importedIds">;
/**
 * Map each client reference reachable from App Router route files to a
 * signature naming the owners that reach it. A route owns its page, layouts,
 * templates, boundaries and parallel slots, which render with it. Intercepting
 * routes (which only render on soft navigation), global-error and
 * global-not-found render on their own, so each is owned by its file, named by
 * its path relative to `root`. References with the same signature are needed
 * together, mirroring Next.js' per-route client entries. The map is in the
 * order a depth-first walk in import order first reaches each reference from
 * the route files in render order, which follows ES module evaluation order.
 *
 * References reachable from no route file (for example vinext's internal
 * runtime references) are omitted and keep their own lazy chunk. So are
 * references that route code reaches through a dynamic import (`next/dynamic`,
 * `React.lazy`), directly or through the dynamically imported module's graph.
 */
export declare function collectClientReferenceRouteSignatures(options: {
  canonicalizeModuleId?: (id: string) => string;
  clientReferenceIds: ReadonlySet<string>;
  getModuleInfo: (id: string) => ModuleGraphInfo | null;
  root: string;
  routes: readonly ClientReferenceGroupRoute[];
  sharedRoots?: readonly string[];
}): Map<string, string>;
export type ClientReferencePreloadPlan = {
  /**
   * Client references any render may use: those reached from outside route
   * files (vinext's runtime, server actions), those of `alwaysRoots`
   * (global-error, the root boundaries), and those no walk reaches.
   */
  always: string[];
  /** The client references each route file reaches, through any import. */
  files: string[][];
  /** Each route pattern's files, as indices into `files`. */
  routes: Map<string, number[]>;
  /** The files of a render without a route, as indices into `files`. */
  routeless: number[];
  /**
   * References route files reach only through static imports, outside
   * `always`. A render may stream one whose module evaluates asynchronously
   * instead of waiting for it; a reference any dynamic import reaches, such as
   * a `next/dynamic` component, always loads first.
   */
  staticOnly: string[];
};
/**
 * Plan which client references SSR loads before rendering each route. A route
 * preloads every client reference its page, layouts, templates, boundaries and
 * parallel slots reach, statically or through dynamic imports (a
 * `next/dynamic` component renders on the server), plus the `always` set.
 * Intercepting routes only render on soft navigation, which SSR never
 * renders, so they add to no set. `entryIds` are the RSC graph's entries:
 * walking them up to route files finds what renders outside any route.
 */
export declare function collectClientReferencePreloadPlan(options: {
  alwaysRoots?: readonly string[];
  canonicalizeModuleId?: (id: string) => string;
  clientReferenceIds: ReadonlySet<string>;
  entryIds: readonly string[];
  getModuleInfo: (id: string) => ModuleGraphInfo | null;
  routelessFiles?: readonly string[];
  routes: readonly ClientReferenceGroupRoute[];
}): ClientReferencePreloadPlan;
/** Export names an importer uses from a module, or `"*"` for all of them. */
type UsedNames = ReadonlySet<string> | "*";
type ModuleBindings = {
  /** Transformed source bytes, not counting import and export-list statements. */
  bytes: number;
  /** Static imports, with the names each one uses. */
  imports: ReadonlyArray<{
    id: string;
    names: UsedNames;
  }>;
  /**
   * Re-exports: `export { a as b } from`, `export * from` (`exportName` and
   * `importName` are `"*"`), `export * as ns from` (`importName` is `"*"`), and
   * imported bindings that the module only re-exports.
   */
  reexports: ReadonlyArray<{
    id: string;
    exportName: string;
    importName: string;
  }>;
};
type LoadedModule = {
  code: string | null;
  importedIds: readonly string[];
  /**
   * Without bindings, every static import of the module counts in full. With
   * them, a side-effect-free module's re-exports only count for the names its
   * importers use, as tree-shaking would keep them.
   */
  bindings?: ModuleBindings;
};
/**
 * Read a module's static imports and re-exports for
 * {@link measureClientReferenceGroupCosts}. Returns undefined when the code does
 * not parse or a specifier does not resolve to one of `importedIds`.
 */
export declare function readClientModuleBindings(options: {
  code: string;
  importedIds: readonly string[];
  resolve: (specifier: string) => Promise<string | null>;
}): Promise<ModuleBindings | undefined>;
/**
 * Estimate, in transformed source bytes, how much code each client reference
 * would add to a route group's chunk: the modules only it uses, plus the cost
 * of every client reference it statically imports (grouping a reference pulls
 * those along). Modules shared with other client references are not charged
 * to any one of them, so shared libraries do not block grouping. With
 * {@link readClientModuleBindings}, a side-effect-free module only charges the
 * re-exports that are imported from it, so a reference that imports one icon
 * from a barrel is not charged for the whole library.
 *
 * `references` maps each client reference id to its module id in the client
 * graph. `isSideEffectFree` reports a module's package `sideEffects` flag as
 * the bundler resolved it. Traversal stops at modules for which `isExcluded`
 * returns true (CSS, always-loaded framework chunks, virtual modules that must
 * not be loaded re-entrantly). A reference whose import graph cannot be fully
 * loaded is reported as `null` so callers keep it out of groups.
 */
export declare function measureClientReferenceGroupCosts(options: {
  references: ReadonlyMap<string, string>;
  loadModule: (id: string) => Promise<LoadedModule>;
  isExcluded: (id: string) => boolean;
  /**
   * Whether a module has no side effects. A side-effect-free module is not
   * loaded until a reference uses one of its exports.
   */
  isSideEffectFree: (id: string) => boolean;
}): Promise<Map<string, number | null>>;
export type ClientReferenceGroup = {
  /** Stable, filename-safe identifier derived from the route signature. */
  key: string;
  /**
   * Member client reference ids in signature (route walk) order, which sets
   * module evaluation and CSS order inside the group chunk.
   */
  referenceIds: string[];
};
/**
 * Group client references that share a route signature. References without a
 * signature, references whose cost is unknown or above `maxCostBytes`, and
 * signatures with a single member stay ungrouped. Group keys derive from the
 * members' `referenceKeys`, so a group keeps its chunk name when routes change
 * but its members do not.
 */
export declare function planClientReferenceGroups(options: {
  referenceIds: ReadonlySet<string>;
  /** Stable, machine-independent key of each client reference. */
  referenceKeys: ReadonlyMap<string, string>;
  signatures: ReadonlyMap<string, string>;
  costs: ReadonlyMap<string, number | null>;
  maxCostBytes: number;
}): ClientReferenceGroup[];
//#endregion