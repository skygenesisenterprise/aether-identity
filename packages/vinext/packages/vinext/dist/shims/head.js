import { useIsAppRouterTree } from "./app-router-tree-context.js";
import React, { Children, isValidElement, useEffect, useRef } from "react";
//#region src/shims/head.ts
/**
* next/head shim
*
* In the Pages Router, <Head> manages document <head> elements.
* - On the server: collects elements into a module-level array that the
*   dev-server reads after render and injects into the HTML <head>.
* - On the client: reduces all mounted <Head> instances into one deduped
*   document.head projection and applies it with DOM manipulation.
*
* In the App Router, <Head> renders nothing and leaves the document head to
* the Metadata API, as in Next.js.
*/
let _ssrHeadChildren = [];
let _documentInitialHead = [];
/** @internal — exposed for unit tests of the client head projection. */
const _clientHeadChildren = /* @__PURE__ */ new Map();
let _clientHeadSyncScheduled = false;
let _getSSRHeadChildren = () => _ssrHeadChildren;
let _resetSSRHeadImpl = () => {
	_ssrHeadChildren = [];
	_documentInitialHead = [];
};
let _getDocumentInitialHead = () => _documentInitialHead;
let _setDocumentInitialHead = (head) => {
	_documentInitialHead = head;
};
/**
* Register ALS-backed state accessors. Called by head-state.ts on import.
* @internal
*/
function _registerHeadStateAccessors(accessors) {
	_getSSRHeadChildren = accessors.getSSRHeadChildren;
	_resetSSRHeadImpl = accessors.resetSSRHead;
	if (accessors.getDocumentInitialHead) _getDocumentInitialHead = accessors.getDocumentInitialHead;
	if (accessors.setDocumentInitialHead) _setDocumentInitialHead = accessors.setDocumentInitialHead;
}
/** Reset the SSR head collector. Call before render. */
function resetSSRHead() {
	_resetSSRHeadImpl();
}
/**
* Register head tags returned by a user `_document.getInitialProps()` call.
* Mirrors Next.js: `_document` may extend the head array passed to its render,
* and those tags are merged into the final `<head>` output. We treat them the
* same as `next/head` children — they go through the same dedupe pipeline so
* later tags (by key or meta-type) win, matching Next.js semantics.
*
* Pass an empty array (or simply don't call this) to skip the merge.
*/
function setDocumentInitialHead(head) {
	_setDocumentInitialHead(head);
}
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
function defaultHead() {
	return [React.createElement("meta", {
		charSet: "utf-8",
		key: "charset"
	}), React.createElement("meta", {
		name: "viewport",
		content: "width=device-width",
		key: "viewport"
	})];
}
/** Get collected head HTML. Call after render. */
function getSSRHeadHTML() {
	return reduceHeadChildren([..._getSSRHeadChildren(), ..._getDocumentInitialHead()], defaultHead()).map((child) => headChildToHTML(child.type, child.props)).filter(Boolean).join("");
}
/**
* Tags allowed inside <head>. Anything else is silently dropped.
* This prevents injection of dangerous elements like <iframe>, <object>, etc.
*/
const ALLOWED_HEAD_TAGS = /* @__PURE__ */ new Set([
	"title",
	"meta",
	"link",
	"style",
	"script",
	"base",
	"noscript"
]);
const ALLOWED_HEAD_TAGS_LIST = Array.from(ALLOWED_HEAD_TAGS).join(", ");
const META_TYPES = [
	"name",
	"httpEquiv",
	"charSet",
	"itemProp"
];
/** Self-closing tags: no inner content, emit as <tag ... /> */
const SELF_CLOSING_HEAD_TAGS = /* @__PURE__ */ new Set([
	"meta",
	"link",
	"base"
]);
/** Tags whose content is raw text — closing-tag sequences must be escaped during SSR. */
const RAW_CONTENT_TAGS = /* @__PURE__ */ new Set(["script", "style"]);
const INLINE_SCRIPT_TAG_RE = /(<\/|<)(s)(cript)/gi;
const INLINE_STYLE_CLOSE_TAG_RE = /<\/(style)/gi;
function warnDisallowedHeadTag(tag) {
	if (process.env.NODE_ENV !== "production") console.warn(`[vinext] <Head> ignoring disallowed tag <${tag}>. Only ${ALLOWED_HEAD_TAGS_LIST} are allowed.`);
}
function collectHeadElements(list, child) {
	if (child == null || typeof child === "boolean" || typeof child === "string" || typeof child === "number") return list;
	if (!isValidElement(child)) return list;
	if (child.type === React.Fragment) return Children.toArray(child.props.children).reduce(collectHeadElements, list);
	if (typeof child.type !== "string") return list;
	if (!ALLOWED_HEAD_TAGS.has(child.type)) {
		warnDisallowedHeadTag(child.type);
		return list;
	}
	return list.concat(child);
}
function normalizeHeadKey(key) {
	if (key == null || typeof key === "number") return null;
	const normalizedKey = String(key);
	const separatorIndex = normalizedKey.indexOf("$");
	return separatorIndex > 0 ? normalizedKey.slice(separatorIndex + 1) : null;
}
function createUniqueHeadFilter() {
	const keys = /* @__PURE__ */ new Set();
	const tags = /* @__PURE__ */ new Set();
	const metaTypes = /* @__PURE__ */ new Set();
	const metaCategories = /* @__PURE__ */ new Map();
	return (child) => {
		let isUnique = true;
		const normalizedKey = normalizeHeadKey(child.key);
		const hasKey = normalizedKey !== null;
		if (normalizedKey) {
			if (keys.has(normalizedKey)) isUnique = false;
			else keys.add(normalizedKey);
		}
		switch (child.type) {
			case "title":
			case "base":
				if (tags.has(child.type)) isUnique = false;
				else tags.add(child.type);
				break;
			case "meta": {
				const props = child.props;
				for (const metaType of META_TYPES) {
					if (!Object.prototype.hasOwnProperty.call(props, metaType)) continue;
					if (metaType === "charSet") {
						if (metaTypes.has(metaType)) isUnique = false;
						else metaTypes.add(metaType);
						continue;
					}
					const category = props[metaType];
					if (typeof category !== "string") continue;
					let categories = metaCategories.get(metaType);
					if (!categories) {
						categories = /* @__PURE__ */ new Set();
						metaCategories.set(metaType, categories);
					}
					if ((metaType !== "name" || !hasKey) && categories.has(category)) isUnique = false;
					else categories.add(category);
				}
				break;
			}
		}
		return isUnique;
	};
}
function reduceHeadChildren(headChildren, defaults = []) {
	return headChildren.reduce((flattenedChildren, child) => flattenedChildren.concat(Children.toArray(child)), []).reduce(collectHeadElements, []).reverse().concat(defaults.slice().reverse()).filter(createUniqueHeadFilter()).reverse();
}
/**
* Validate an HTML attribute name. Rejects names that could break out of
* the attribute context during SSR serialization, or that represent inline
* event handlers (on*). Only allows alphanumeric characters, hyphens, and
* common data-attribute patterns.
*/
const SAFE_ATTR_NAME_RE = /^[a-zA-Z][a-zA-Z0-9\-:.]*$/;
function isSafeAttrName(name) {
	if (!SAFE_ATTR_NAME_RE.test(name)) return false;
	if (name.length > 2 && (name[0] === "o" || name[0] === "O") && (name[1] === "n" || name[1] === "N")) return false;
	return true;
}
/**
* Map React JSX attribute names to their HTML serialised form for the small
* set of head-relevant attributes where the two differ. React's own renderer
* normalises these automatically, but we serialise tags by hand so they reach
* the final HTML in the canonical lowercase / kebab-case shape that browsers
* (and Next.js's `test/e2e/next-head/index.test.ts`) expect.
*/
const JSX_TO_HTML_ATTR_MAP = {
	charSet: "charset",
	httpEquiv: "http-equiv",
	acceptCharset: "accept-charset",
	itemProp: "itemprop",
	itemType: "itemtype",
	itemID: "itemid",
	itemRef: "itemref",
	itemScope: "itemscope",
	crossOrigin: "crossorigin",
	referrerPolicy: "referrerpolicy"
};
function jsxAttrToHtml(name) {
	return JSX_TO_HTML_ATTR_MAP[name] ?? name;
}
/**
* Convert props + tag to an HTML string for SSR head injection.
* Callers must only pass tags that have already been validated against
* ALLOWED_HEAD_TAGS (e.g. via reduceHeadChildren / collectHeadElements).
*/
function headChildToHTML(tag, props) {
	const attrs = [];
	let innerHTML = "";
	const rawHtml = getDangerouslySetInnerHTML(props.dangerouslySetInnerHTML);
	if (rawHtml != null) innerHTML = rawHtml;
	else if (typeof props.children === "string") innerHTML = escapeHTML(props.children);
	else if (Array.isArray(props.children)) innerHTML = escapeHTML(props.children.join(""));
	for (const [key, value] of Object.entries(props)) if (key === "children" || key === "dangerouslySetInnerHTML") continue;
	else if (key === "className") attrs.push(`class="${escapeAttr(String(value))}"`);
	else if (typeof value === "string") {
		if (!isSafeAttrName(key)) continue;
		attrs.push(`${jsxAttrToHtml(key)}="${escapeAttr(value)}"`);
	} else if (typeof value === "boolean" && value) {
		if (!isSafeAttrName(key)) continue;
		attrs.push(jsxAttrToHtml(key));
	}
	const attrStr = attrs.length ? " " + attrs.join(" ") : "";
	if (SELF_CLOSING_HEAD_TAGS.has(tag)) return `<${tag}${attrStr} data-next-head="" />`;
	if (RAW_CONTENT_TAGS.has(tag) && innerHTML) innerHTML = escapeInlineContent(innerHTML, tag);
	return `<${tag}${attrStr} data-next-head="">${innerHTML}</${tag}>`;
}
function escapeHTML(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(s) {
	return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/**
* Escape content that will be placed inside a raw <script> or <style> tag
* during SSR, so nothing in the content can move where the element ends.
*
* For scripts we mirror React Fizz's escaping of script children: `<script`
* and `<\/script` (case-insensitive) become `<\u0073cript` and `</\u0073cript`
* (`\u0053` for an uppercase `S`). The escape is equivalent in JS strings,
* regexes, template literals, comments and identifiers. Escaping only the
* closing tag is not enough: `<!--<script>` puts the tokenizer in the
* double-escaped script state, where the real `<\/script>` no longer closes it.
*
* For styles we replace `</style` with `<\/style`, which is harmless in CSS
* string context but prevents the HTML parser from seeing a closing tag.
*/
function escapeInlineContent(content, tag) {
	if (tag === "script") return content.replace(INLINE_SCRIPT_TAG_RE, (_match, prefix, s, suffix) => `${prefix}${s === "s" ? "\\u0073" : "\\u0053"}${suffix}`);
	if (tag === "style") return content.replace(INLINE_STYLE_CLOSE_TAG_RE, "<\\/$1");
	return content;
}
function getDangerouslySetInnerHTML(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const html = Reflect.get(value, "__html");
	return typeof html === "string" ? html : void 0;
}
function _applyHeadPropsToElement(domEl, props) {
	const rawHtml = getDangerouslySetInnerHTML(props.dangerouslySetInnerHTML);
	if (rawHtml != null) domEl.innerHTML = rawHtml;
	else if (typeof props.children === "string") domEl.textContent = props.children;
	else if (Array.isArray(props.children)) domEl.textContent = props.children.join("");
	for (const [key, value] of Object.entries(props)) if (key === "children" || key === "dangerouslySetInnerHTML") continue;
	else if (key === "className") domEl.setAttribute("class", String(value));
	else if (typeof value === "boolean" && value) {
		if (!isSafeAttrName(key)) continue;
		domEl.setAttribute(jsxAttrToHtml(key), "");
	} else if (typeof value === "string") {
		if (!isSafeAttrName(key)) continue;
		domEl.setAttribute(jsxAttrToHtml(key), value);
	}
}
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
function isEqualHeadNode(oldTag, newTag) {
	if (typeof HTMLElement !== "undefined" && oldTag instanceof HTMLElement && newTag instanceof HTMLElement) {
		const nonce = newTag.getAttribute("nonce");
		if (nonce && !oldTag.getAttribute("nonce")) {
			const cloneTag = newTag.cloneNode(true);
			cloneTag.setAttribute("nonce", "");
			cloneTag.nonce = nonce;
			return nonce === oldTag.nonce && oldTag.isEqualNode(cloneTag);
		}
	}
	return oldTag.isEqualNode(newTag);
}
function scheduleClientHeadSync() {
	if (_clientHeadSyncScheduled) return;
	_clientHeadSyncScheduled = true;
	queueMicrotask(() => {
		_clientHeadSyncScheduled = false;
		_syncClientHead();
	});
}
/** @internal — register/update one mounted Head instance and batch reconciliation. */
function _updateClientHeadInstance(instanceId, children) {
	_clientHeadChildren.delete(instanceId);
	_clientHeadChildren.set(instanceId, children);
	scheduleClientHeadSync();
}
/** @internal — unregister one mounted Head instance and batch reconciliation. */
function _removeClientHeadInstance(instanceId) {
	_clientHeadChildren.delete(instanceId);
	scheduleClientHeadSync();
}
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
function _syncClientHead() {
	const headEl = document.head;
	if (!headEl) return;
	const oldTags = new Set(headEl.querySelectorAll("[data-next-head]"));
	const charsetEl = headEl.querySelector("meta[charset]");
	if (charsetEl) oldTags.add(charsetEl);
	const desiredHead = reduceHeadChildren([..._clientHeadChildren.values()], defaultHead());
	const titleChildren = (desiredHead.find((child) => child.type === "title")?.props)?.children;
	const titleText = typeof titleChildren === "string" ? titleChildren : Array.isArray(titleChildren) ? titleChildren.join("") : "";
	if (document.title !== titleText) document.title = titleText;
	for (const oldTag of oldTags) if (oldTag.tagName.toLowerCase() === "title") oldTags.delete(oldTag);
	const newTags = [];
	for (const child of desiredHead) {
		if (typeof child.type !== "string") continue;
		if (child.type === "title") continue;
		const domEl = document.createElement(child.type);
		_applyHeadPropsToElement(domEl, child.props);
		domEl.setAttribute("data-next-head", "");
		let isNew = true;
		for (const oldTag of oldTags) if (isEqualHeadNode(oldTag, domEl)) {
			oldTags.delete(oldTag);
			isNew = false;
			break;
		}
		if (isNew) newTags.push(domEl);
	}
	for (const oldTag of oldTags) oldTag.parentNode?.removeChild(oldTag);
	const tagTypeOrder = [
		"meta",
		"base",
		"link",
		"style",
		"script",
		"noscript"
	];
	const getTagTypeOrder = (tag) => {
		const index = tagTypeOrder.indexOf(tag.tagName.toLowerCase());
		return index === -1 ? Number.POSITIVE_INFINITY : index;
	};
	newTags.sort((left, right) => getTagTypeOrder(left) - getTagTypeOrder(right));
	for (const newTag of newTags) if (newTag.tagName.toLowerCase() === "meta" && newTag.getAttribute("charset") !== null) headEl.prepend(newTag);
	else headEl.appendChild(newTag);
}
function PagesRouterHead({ children }) {
	const headInstanceIdRef = useRef(null);
	if (headInstanceIdRef.current === null) headInstanceIdRef.current = Symbol("vinext-head");
	if (typeof window === "undefined") {
		_getSSRHeadChildren().push(children);
		return React.createElement(React.Fragment);
	}
	useEffect(() => {
		const instanceId = headInstanceIdRef.current;
		return () => {
			_removeClientHeadInstance(instanceId);
		};
	}, []);
	useEffect(() => {
		const instanceId = headInstanceIdRef.current;
		_updateClientHeadInstance(instanceId, children);
	});
	return React.createElement(React.Fragment);
}
/**
* Next.js ignores next/head in the App Router. Server components import a
* no-op Head, and client components get a HeadManagerContext without
* `mountedInstances`, so their tags never reach the document. Skip both the
* SSR collection and the client head sync there, so a client component
* shared with the Pages Router cannot override the Metadata API's tags.
*/
function Head(props) {
	if (useIsAppRouterTree()) return React.createElement(React.Fragment);
	return React.createElement(PagesRouterHead, props);
}
//#endregion
export { _applyHeadPropsToElement, _clientHeadChildren, _registerHeadStateAccessors, _removeClientHeadInstance, _syncClientHead, _updateClientHeadInstance, Head as default, defaultHead, escapeAttr, escapeInlineContent, getSSRHeadHTML, isEqualHeadNode, isSafeAttrName, reduceHeadChildren, resetSSRHead, setDocumentInitialHead };
