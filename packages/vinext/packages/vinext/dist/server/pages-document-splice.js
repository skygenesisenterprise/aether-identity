import { getDocumentHeadCloseMarker, getDocumentHeadOpenMarker, getDocumentMainPlaceholder, getDocumentScriptsPlaceholder } from "../shims/document-placeholders.js";
//#region src/server/pages-document-splice.ts
/**
* Splices framework output into a serialized custom Pages Router Document.
*
* `<Head>`, `<Main />` and `<NextScript />` mark their splice points with the
* per-render token from `vinext/shims/document-placeholders`, so nothing the
* Document renders can be taken for one. Each edit slices at a located index
* instead of calling `String#replace`, so inserted HTML is never parsed for
* `$&`-style replacement patterns. Like Next.js, a Document that leaves out
* one of those components gets nothing inserted for it.
*/
function spliceMarker(html, marker, insertion) {
	const index = html.indexOf(marker);
	if (index === -1) return html;
	return html.slice(0, index) + insertion + html.slice(index + marker.length);
}
/**
* Drop `<Head>`'s marker attribute and insert `insertion` right after its
* opening tag. Dev HTML transforms may add attributes after the marker.
*/
function spliceDocumentHeadOpen(html, token, insertion) {
	const marker = getDocumentHeadOpenMarker(token);
	const index = html.indexOf(marker);
	if (index === -1) return html;
	const tagEnd = html.indexOf(">", index + marker.length) + 1;
	if (tagEnd === 0) return html;
	return html.slice(0, index) + html.slice(index + marker.length, tagEnd) + insertion + html.slice(tagEnd);
}
/** Insert `insertion` right before `<Head>`'s closing tag. */
function spliceDocumentHeadClose(html, token, insertion) {
	return spliceMarker(html, getDocumentHeadCloseMarker(token), insertion);
}
/** Put the generated hydration scripts where `<NextScript />` rendered. */
function spliceDocumentScripts(html, token, scripts) {
	return spliceMarker(html, getDocumentScriptsPlaceholder(token), scripts);
}
/**
* Split the Document where `<Main />` rendered. Like Next.js, a Document
* without `<Main />` gets the page body after its own markup.
*/
function splitDocumentAtMain(html, token) {
	const placeholder = getDocumentMainPlaceholder(token);
	const index = html.indexOf(placeholder);
	if (index === -1) return {
		prefix: html,
		suffix: ""
	};
	return {
		prefix: html.slice(0, index),
		suffix: html.slice(index + placeholder.length)
	};
}
//#endregion
export { spliceDocumentHeadClose, spliceDocumentHeadOpen, spliceDocumentScripts, splitDocumentAtMain };
