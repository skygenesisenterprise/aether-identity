import { safeJsonStringify } from "../server/html.js";
import { DOCUMENT_HEAD_CLOSE_ATTRIBUTE, DOCUMENT_HEAD_OPEN_ATTRIBUTE, getDocumentMainPlaceholder, getDocumentScriptsPlaceholder, useDocumentPlaceholderToken } from "./document-placeholders.js";
import React from "react";
import { Fragment as Fragment$1, jsx, jsxs } from "react/jsx-runtime";
//#region src/shims/document.tsx
/**
* next/document shim
*
* Provides Html, Head, Main, NextScript, and the class-based Document API for
* custom Pages Router documents. Vinext's renderer replaces the Main and
* NextScript placeholders with the rendered page and hydration scripts.
*/
const documentAssetMarkerAttributes = {
	headNonce: "data-vinext-head-nonce",
	headCrossOrigin: "data-vinext-head-cross-origin",
	scriptNonce: "data-vinext-script-nonce",
	scriptCrossOrigin: "data-vinext-script-cross-origin"
};
const HtmlContext = React.createContext(void 0);
function Html(props) {
	return /* @__PURE__ */ jsx("html", { ...props });
}
var Head = class extends React.Component {
	static contextType = HtmlContext;
	getCssLinks(_files) {
		return null;
	}
	getPreloadDynamicChunks() {
		return [];
	}
	getPreloadMainLinks(_files) {
		return null;
	}
	getBeforeInteractiveInlineScripts() {
		return [];
	}
	getDynamicChunks(_files) {
		return [];
	}
	getPreNextScripts() {
		return /* @__PURE__ */ jsx(Fragment$1, {});
	}
	getScripts(_files) {
		return [];
	}
	getPolyfillScripts() {
		return [];
	}
	render() {
		const { children, nonce, crossOrigin, ...props } = this.props;
		return /* @__PURE__ */ jsx(DocumentHeadElement, {
			...props,
			...nonce ? { [documentAssetMarkerAttributes.headNonce]: nonce } : {},
			...crossOrigin ? { [documentAssetMarkerAttributes.headCrossOrigin]: crossOrigin } : {},
			children
		});
	}
};
function DocumentHeadElement({ children, ...props }) {
	const token = useDocumentPlaceholderToken();
	return /* @__PURE__ */ jsxs("head", {
		...props,
		...token ? { [DOCUMENT_HEAD_OPEN_ATTRIBUTE]: token } : {},
		children: [children, token ? /* @__PURE__ */ jsx("template", { [DOCUMENT_HEAD_CLOSE_ATTRIBUTE]: token }) : null]
	});
}
function Main() {
	const token = useDocumentPlaceholderToken();
	return /* @__PURE__ */ jsx("div", {
		id: "__next",
		dangerouslySetInnerHTML: { __html: getDocumentMainPlaceholder(token) }
	});
}
var NextScript = class extends React.Component {
	static contextType = HtmlContext;
	getDynamicChunks(_files) {
		return [];
	}
	getPreNextScripts() {
		return /* @__PURE__ */ jsx(Fragment$1, {});
	}
	getScripts(_files) {
		return [];
	}
	getPolyfillScripts() {
		return [];
	}
	static getInlineScriptSource(context) {
		return safeJsonStringify(context.__NEXT_DATA__);
	}
	render() {
		const { nonce, crossOrigin } = this.props;
		return /* @__PURE__ */ jsx(NextScriptPlaceholder, {
			...nonce ? { [documentAssetMarkerAttributes.scriptNonce]: nonce } : {},
			...crossOrigin ? { [documentAssetMarkerAttributes.scriptCrossOrigin]: crossOrigin } : {}
		});
	}
};
function NextScriptPlaceholder(props) {
	const token = useDocumentPlaceholderToken();
	return /* @__PURE__ */ jsx("span", {
		...props,
		dangerouslySetInnerHTML: { __html: getDocumentScriptsPlaceholder(token) }
	});
}
var Document = class extends React.Component {
	static getInitialProps(ctx) {
		return ctx.defaultGetInitialProps(ctx);
	}
	render() {
		return /* @__PURE__ */ jsxs(Html, { children: [/* @__PURE__ */ jsx(Head, {}), /* @__PURE__ */ jsxs("body", { children: [/* @__PURE__ */ jsx(Main, {}), /* @__PURE__ */ jsx(NextScript, {})] })] });
	}
};
//#endregion
export { Head, Html, Main, NextScript, Document as default };
