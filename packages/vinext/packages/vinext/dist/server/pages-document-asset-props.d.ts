//#region src/server/pages-document-asset-props.d.ts
export type DocumentAssetProps = {
  headNonce?: string;
  headCrossOrigin?: string;
  scriptNonce?: string;
  scriptCrossOrigin?: string;
};
type ApplyDocumentAssetPropsOptions = {
  configuredCrossOrigin?: string;
  protectedAssetMarker?: string;
  scriptOwner?: "head" | "next-script";
};
/**
 * Read and strip the nonce and crossOrigin props that `<Head>` and
 * `<NextScript />` recorded on their tags, found by this render's token.
 */
export declare function extractDocumentAssetProps(html: string, token: string): {
  html: string;
  props: DocumentAssetProps;
};
/**
 * Protect asset tags whose attributes already have a more specific owner while
 * Vite runs its HTML transforms. Tags injected by Vite after this marker pass
 * remain unmarked, so Document/config props can still be applied to them.
 */
export declare function markDocumentAssetPropsProtectedTags(html: string, markerAttribute: string): string;
export declare function stripDocumentAssetPropsProtectionMarkers(html: string, markerAttribute: string): string;
export declare function applyDocumentAssetProps(html: string, props: DocumentAssetProps, options?: ApplyDocumentAssetPropsOptions): string;
//#endregion