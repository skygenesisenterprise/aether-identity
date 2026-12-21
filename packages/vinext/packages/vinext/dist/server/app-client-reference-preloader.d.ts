//#region src/server/app-client-reference-preloader.d.ts
type ClientReferenceRequire = (id: string) => Promise<unknown>;
type ClientReferenceMap = Readonly<Record<string, unknown>>;
type ClientReferencePreloaderOptions = {
  getReferences: () => ClientReferenceMap | undefined;
  getClientRequire: () => ClientReferenceRequire | undefined;
  onPreloadError?: (id: string, error: unknown) => void;
};
type ClientReferencePreloader = {
  /**
   * Load `referenceIds` in order, or every reference without them. The
   * returned promise doesn't wait for those in `streamedIds`.
   */
  preload: (referenceIds?: Iterable<string>, streamedIds?: ReadonlySet<string>) => Promise<void>;
};
/**
 * The client references each App Router route preloads before SSR, generated
 * by plugins/rsc-client-reference-loaders.ts from the RSC build's module graph.
 * Each list holds indices into `references`, or for routes into `files`.
 */
export type RouteClientReferences = {
  /** Client reference keys. */
  references: readonly string[];
  /** References any render may use, whatever its route. */
  always: readonly number[];
  /** The references each route file reaches. */
  files: readonly (readonly number[])[];
  /** Each route pattern's files. */
  routes: Readonly<Record<string, readonly number[]>>;
  /** The files of a render without a route, such as a route-miss 404. */
  routeless: readonly number[];
  /**
   * References whose SSR modules evaluate asynchronously (top-level await),
   * which a render streams instead of waiting for.
   */
  async: readonly number[];
};
/** The client references a render loads, and those it streams instead of waiting for. */
export type RouteClientReferenceSet = {
  /**
   * In import order: the `always` set, then each route file's references in
   * the order its route files render.
   */
  references: string[];
  streamed: string[];
};
/**
 * The client references a render of `routePattern` preloads, or of no route
 * when it is null, and those it streams.
 * Undefined, meaning every reference, without a plan or a route to look up,
 * or for a pattern the plan doesn't know.
 */
export declare function resolveRouteClientReferences(plan: RouteClientReferences | null, routePattern: string | null | undefined): RouteClientReferenceSet | undefined;
export declare function createClientReferencePreloader(options: ClientReferencePreloaderOptions): ClientReferencePreloader;
//#endregion