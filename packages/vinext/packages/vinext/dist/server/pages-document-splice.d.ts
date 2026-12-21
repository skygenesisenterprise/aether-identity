//#region src/server/pages-document-splice.d.ts
/**
 * Drop `<Head>`'s marker attribute and insert `insertion` right after its
 * opening tag. Dev HTML transforms may add attributes after the marker.
 */
export declare function spliceDocumentHeadOpen(html: string, token: string, insertion: string): string;
/** Insert `insertion` right before `<Head>`'s closing tag. */
export declare function spliceDocumentHeadClose(html: string, token: string, insertion: string): string;
/** Put the generated hydration scripts where `<NextScript />` rendered. */
export declare function spliceDocumentScripts(html: string, token: string, scripts: string): string;
/**
 * Split the Document where `<Main />` rendered. Like Next.js, a Document
 * without `<Main />` gets the page body after its own markup.
 */
export declare function splitDocumentAtMain(html: string, token: string): {
  prefix: string;
  suffix: string;
};
//#endregion