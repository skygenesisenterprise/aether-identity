import { AssetCrossOrigin } from "./pages-client-assets.js";
import { RouteClientReferenceSet } from "./app-client-reference-preloader.js";
//#region src/server/app-streamed-client-references.d.ts
type ClientReferenceLoader = () => Promise<unknown>;
/** A render's streamed references, and the stylesheets the render linked. */
export type StreamedClientReferences = {
  /** The render's CSP nonce for the scripts it hints. */
  nonce: string | undefined;
  /** next.config's crossOrigin for the assets it links; "" when unset. */
  crossOrigin: AssetCrossOrigin;
  streamed: ReadonlySet<string>;
  /** Each of the route's references' position in import order. */
  positions: ReadonlyMap<string, number>;
  /** Streamed references whose stylesheets aren't linked yet, in import order. */
  unlinked: string[];
  linkedStylesheets: Set<string>;
};
/**
 * Wrap plugin-rsc's client-reference loader before any client reference
 * loads; a production build calls this as its SSR entry starts. `asyncIds` are
 * the references any route may stream, and `getLoader` returns a reference's
 * own loader from the client-references module.
 */
export declare function wrapClientReferenceRequire(asyncIds: ReadonlySet<string>, getLoader: (id: string) => ClientReferenceLoader | undefined): void;
export declare function createStreamedClientReferences(route: RouteClientReferenceSet | undefined, nonce: string | undefined, crossOrigin: AssetCrossOrigin): StreamedClientReferences;
/**
 * Forget the stylesheets a discarded render linked, so the render that
 * replaces it links them again.
 */
export declare function resetStreamedClientReferences(render: StreamedClientReferences | null, route: RouteClientReferenceSet | undefined): void;
/** Run a render, and the Flight stream it reads, with its streamed references. */
export declare function runWithStreamedClientReferences<R>(render: StreamedClientReferences, fn: () => R): R;
/**
 * The `<head>` links of the streamed stylesheets a render's shell left
 * unlinked, those of streamed references after every reference it rendered.
 */
export declare function renderStreamedStylesheets(render: StreamedClientReferences): string;
//#endregion