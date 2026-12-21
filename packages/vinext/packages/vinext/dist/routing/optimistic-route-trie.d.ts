//#region src/routing/optimistic-route-trie.d.ts
type OptimisticTrieRoute = {
  readonly patternParts: readonly string[];
};
export type OptimisticRouteTrieNode<Route extends OptimisticTrieRoute> = {
  catchAllChild: {
    paramName: string;
    route: Route;
  } | null;
  dynamicChild: {
    node: OptimisticRouteTrieNode<Route>;
    paramName: string;
  } | null;
  optionalCatchAllChild: {
    paramName: string;
    route: Route;
  } | null;
  route: Route | null;
  staticChildren: Map<string, OptimisticRouteTrieNode<Route>>;
};
export type OptimisticRouteTrieMatch<Route extends OptimisticTrieRoute> = {
  params: Record<string, string | string[]>;
  route: Route;
};
export declare function buildOptimisticRouteTrie<Route extends OptimisticTrieRoute>(routes: Iterable<Route>, onDynamicSegmentConflict?: (existingParamName: string, part: string) => void): OptimisticRouteTrieNode<Route>;
export declare function matchOptimisticRouteTrie<Route extends OptimisticTrieRoute>(trie: OptimisticRouteTrieNode<Route>, urlParts: readonly string[]): OptimisticRouteTrieMatch<Route> | null;
//#endregion