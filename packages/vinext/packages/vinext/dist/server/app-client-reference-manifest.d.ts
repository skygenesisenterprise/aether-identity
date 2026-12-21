import { ClientReferenceChunks } from "../utils/client-reference-chunks.js";
//#region src/server/app-client-reference-manifest.d.ts
type ClientManifestEntry = {
  id: string;
  name: string;
  chunks: string[];
  async?: boolean;
};
type ClientManifest = Record<string, ClientManifestEntry>;
/**
 * Names the chunks each client reference loads in its Flight row, as Next.js
 * does, so the browser loads a reference without a registry of every client
 * reference in the app (see shims/internal/client-reference-loader.ts). Returns a
 * function that wraps @vitejs/plugin-rsc's client manifest, which leaves the
 * chunks empty. Without chunk data (development, or `rsc: false`) it returns
 * the manifest unchanged.
 */
export declare function createClientReferenceChunksManifest(referenceChunks: ClientReferenceChunks | undefined): (manifest: ClientManifest) => ClientManifest;
/**
 * The SSR Flight client's consumer manifest. React's webpack binding loads the
 * chunks a client reference's row names before requiring the reference, which
 * only the browser can do, so SSR resolves each reference to itself without
 * them. A null `moduleLoading` keeps React from preinitializing the chunks as
 * classic scripts; SSR preloads them through @vitejs/plugin-rsc instead.
 */
export declare const ssrServerConsumerManifest: {
  moduleMap: Record<string, Record<string, ClientManifestEntry>>;
  moduleLoading: null;
};
//#endregion