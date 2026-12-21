import React from "react";
//#region src/shims/document-placeholders.d.ts
/** Attribute `<Head>` adds last on its opening tag. */
export declare const DOCUMENT_HEAD_OPEN_ATTRIBUTE = "data-vinext-head-open";
/** Attribute of the `<template>` `<Head>` renders as its last child. */
export declare const DOCUMENT_HEAD_CLOSE_ATTRIBUTE = "data-vinext-head-close";
export declare function createDocumentPlaceholderToken(): string;
export declare function withDocumentPlaceholders(element: React.ReactElement, token: string): React.ReactElement;
export declare function useDocumentPlaceholderToken(): string | null;
/**
 * `<Main />`'s placeholder. Without a renderer-provided token (a Document
 * rendered on its own, e.g. in tests) it falls back to a static comment.
 */
export declare function getDocumentMainPlaceholder(token: string | null): string;
export declare function getDocumentScriptsPlaceholder(token: string | null): string;
/** The marker attribute on `<Head>`'s opening tag. */
export declare function getDocumentHeadOpenMarker(token: string): string;
export declare function getDocumentHeadCloseMarker(token: string): string;
//#endregion