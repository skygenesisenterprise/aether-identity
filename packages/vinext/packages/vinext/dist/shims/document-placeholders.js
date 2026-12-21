import React from "react";
//#region src/shims/document-placeholders.ts
/**
* Per-render placeholders for the Pages Router `next/document` shims.
*
* The renderers splice the page body, `next/head` output, asset tags and
* hydration scripts into the serialized custom Document. Each render provides
* a fresh random token, and `<Head>`, `<Main />` and `<NextScript />` mark
* their splice points with it. Nothing the Document renders, request data in
* raw `<script>` text included, can know the token, so nothing can be mistaken
* for a splice point.
*/
const DocumentPlaceholderContext = React.createContext(null);
/** Attribute `<Head>` adds last on its opening tag. */
const DOCUMENT_HEAD_OPEN_ATTRIBUTE = "data-vinext-head-open";
/** Attribute of the `<template>` `<Head>` renders as its last child. */
const DOCUMENT_HEAD_CLOSE_ATTRIBUTE = "data-vinext-head-close";
function createDocumentPlaceholderToken() {
	return crypto.randomUUID();
}
function withDocumentPlaceholders(element, token) {
	return React.createElement(DocumentPlaceholderContext.Provider, { value: token }, element);
}
function useDocumentPlaceholderToken() {
	return React.useContext(DocumentPlaceholderContext);
}
/**
* `<Main />`'s placeholder. Without a renderer-provided token (a Document
* rendered on its own, e.g. in tests) it falls back to a static comment.
*/
function getDocumentMainPlaceholder(token) {
	return token ? `<!--__NEXT_MAIN__:${token}-->` : "<!-- __NEXT_MAIN__ -->";
}
function getDocumentScriptsPlaceholder(token) {
	return token ? `<!--__NEXT_SCRIPTS__:${token}-->` : "<!-- __NEXT_SCRIPTS__ -->";
}
/** The marker attribute on `<Head>`'s opening tag. */
function getDocumentHeadOpenMarker(token) {
	return ` ${DOCUMENT_HEAD_OPEN_ATTRIBUTE}="${token}"`;
}
function getDocumentHeadCloseMarker(token) {
	return `<template ${DOCUMENT_HEAD_CLOSE_ATTRIBUTE}="${token}"></template>`;
}
//#endregion
export { DOCUMENT_HEAD_CLOSE_ATTRIBUTE, DOCUMENT_HEAD_OPEN_ATTRIBUTE, createDocumentPlaceholderToken, getDocumentHeadCloseMarker, getDocumentHeadOpenMarker, getDocumentMainPlaceholder, getDocumentScriptsPlaceholder, useDocumentPlaceholderToken, withDocumentPlaceholders };
