import React from "react";
//#region src/shims/head.d.ts
type HeadProps = {
  children?: React.ReactNode;
};
/** @internal — exposed for unit tests of the client head projection. */
export declare const _clientHeadChildren: Map<symbol, React.ReactNode>;
/**
 * Register ALS-backed state accessors. Called by head-state.ts on import.
 * @internal
 */
export declare function _registerHeadStateAccessors(accessors: {
  getSSRHeadChildren: () => React.ReactNode[];
  resetSSRHead: () => void;
  getDocumentInitialHead?: () => React.ReactNode[];
  setDocumentInitialHead?: (head: React.ReactNode[]) => void;
}): void;
/** Reset the SSR head collector. Call before render. */
export declare function resetSSRHead(): void;
/**
 * Register head tags returned by a user `_document.getInitialProps()` call.
 * Mirrors Next.js: `_document` may extend the head array passed to its render,
 * and those tags are merged into the final `<head>` output. We treat them the
 * same as `next/head` children — they go through the same dedupe pipeline so
 * later tags (by key or meta-type) win, matching Next.js semantics.
 *
 * Pass an empty array (or simply don't call this) to skip the merge.
 */
export declare function setDocumentInitialHead(head: React.ReactNode[]): void;
/**
 * Default head tags emitted alongside every Pages Router render — charset
 * first, then viewport. Mirrors Next.js's `defaultHead()` in
 * `packages/next/src/shared/lib/head.tsx`, which seeds the head array used
 * by `HeadManagerContext` before any user `<Head>` reduces over it.
 *
 * The canonical Next.js order is `<meta charset>` then `<meta viewport>`
 * then user tags, all with `data-next-head=""`. See assertion in
 * `test/e2e/next-head/index.test.ts`.
 */
export declare function defaultHead(): React.ReactElement[];
/** Get collected head HTML. Call after render. */
export declare function getSSRHeadHTML(): string;
type HeadDOMElement = Pick<HTMLElement, "innerHTML" | "setAttribute" | "textContent">;
export declare function reduceHeadChildren(headChildren: React.ReactNode[], defaults?: React.ReactElement[]): React.ReactElement[];
export declare function isSafeAttrName(name: string): boolean;
export declare function escapeAttr(s: string): string;
/**
 * Escape content that will be placed inside a raw <script> or <style> tag
 * during SSR, so nothing in the content can move where the element ends.
 *
 * For scripts we mirror React Fizz's escaping of script children: `<script`
 * and `</script` (case-insensitive) become `<\u0073cript` and `</\u0073cript`
 * (`\u0053` for an uppercase `S`). The escape is equivalent in JS strings,
 * regexes, template literals, comments and identifiers. Escaping only the
 * closing tag is not enough: `<!--<script>` puts the tokenizer in the
 * double-escaped script state, where the real `</script>` no longer closes it.
 *
 * For styles we replace `</style` with `<\/style`, which is harmless in CSS
 * string context but prevents the HTML parser from seeing a closing tag.
 */
export declare function escapeInlineContent(content: string, tag: string): string;
export declare function _applyHeadPropsToElement(domEl: HeadDOMElement, props: Record<string, unknown>): void;
/**
 * Compare an existing head element with a newly-created projection.
 *
 * Chromium and Firefox hide the nonce HTML attribute after a node is inserted
 * under CSP while preserving the `nonce` property. Normalize that browser
 * behavior before comparing so unchanged nonce-bearing scripts/styles are not
 * removed, re-executed, and appended at the end of `<head>`.
 *
 * Ported from Next.js: packages/next/src/client/head-manager.ts.
 */
export declare function isEqualHeadNode(oldTag: Element, newTag: Element): boolean;
/** @internal — register/update one mounted Head instance and batch reconciliation. */
export declare function _updateClientHeadInstance(instanceId: symbol, children: React.ReactNode): void;
/** @internal — unregister one mounted Head instance and batch reconciliation. */
export declare function _removeClientHeadInstance(instanceId: symbol): void;
/**
 * Reconcile the document <head> against the desired projection.
 *
 * Mirrors Next.js's client `head-manager.ts` `updateElements()`: rather than
 * wiping every [data-next-head] node and re-appending (which reorders the
 * SSR-emitted tags to the end of <head> and causes flicker on each update),
 * we diff the desired tags against the existing ones with isEqualNode(). Tags
 * that already match are left untouched in their original DOM position, only
 * genuinely new tags are inserted, and stale tags are removed.
 *
 * The desired list seeds defaultHead() (charset + viewport) ahead of user
 * tags — matching the SSR path in getSSRHeadHTML() and Next.js's
 * reduceComponents(), which always concatenates defaultHead() on both server
 * and client. Without it the first <Head> mount after hydration would drop the
 * server-rendered defaults. A user <meta charSet> or <meta name="viewport">
 * still replaces the matching default through the dedupe pipeline.
 *
 * @internal — exported for unit tests; called from the Head client effect.
 */
export declare function _syncClientHead(): void;
/**
 * Next.js ignores next/head in the App Router. Server components import a
 * no-op Head, and client components get a HeadManagerContext without
 * `mountedInstances`, so their tags never reach the document. Skip both the
 * SSR collection and the client head sync there, so a client component
 * shared with the Pages Router cannot override the Metadata API's tags.
 */
declare function Head(props: HeadProps): React.ReactElement;
//#endregion
export { Head as default };