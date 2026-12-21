import { isPromiseLike } from "../utils/promise.js";
import { Fragment, isValidElement } from "react";
//#region src/server/app-page-probe.ts
const DEFAULT_SUBTREE_PROBE_MAX_DEPTH = 32;
const DEFAULT_SUBTREE_PROBE_MAX_NODES = 1e3;
const REACT_FORWARD_REF_TYPE = Symbol.for("react.forward_ref");
const REACT_LAZY_TYPE = Symbol.for("react.lazy");
const REACT_MEMO_TYPE = Symbol.for("react.memo");
const REACT_CLIENT_REFERENCE_TYPE = Symbol.for("react.client.reference");
var AppPageSubtreeProbeLimitError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "AppPageSubtreeProbeLimitError";
	}
};
var AppPageSubtreeProbeUnsupportedIterableError = class extends Error {
	constructor() {
		super("App page layout subtree probe cannot safely inspect iterable children");
		this.name = "AppPageSubtreeProbeUnsupportedIterableError";
	}
};
function isIterable(value) {
	return Boolean(value && typeof value !== "string" && typeof value === "object" && Symbol.iterator in value && typeof value[Symbol.iterator] === "function");
}
function isProbeReactElement(value) {
	return isValidElement(value);
}
function isObjectLike(value) {
	return (typeof value === "object" || typeof value === "function") && value !== null;
}
function isUnknownFunction(value) {
	return typeof value === "function";
}
function isReactClientReference(value) {
	return isObjectLike(value) && Reflect.get(value, "$$typeof") === REACT_CLIENT_REFERENCE_TYPE;
}
function readReactMemoType(value) {
	if (!isObjectLike(value) || Reflect.get(value, "$$typeof") !== REACT_MEMO_TYPE) return null;
	return { innerType: Reflect.get(value, "type") };
}
function readReactLazyType(value) {
	if (!isObjectLike(value) || Reflect.get(value, "$$typeof") !== REACT_LAZY_TYPE) return null;
	const init = Reflect.get(value, "_init");
	if (!isUnknownFunction(init)) return null;
	return {
		init,
		payload: Reflect.get(value, "_payload")
	};
}
function readReactForwardRefRender(value) {
	if (!isObjectLike(value) || Reflect.get(value, "$$typeof") !== REACT_FORWARD_REF_TYPE) return null;
	const render = Reflect.get(value, "render");
	return isUnknownFunction(render) ? render : null;
}
async function resolveReactLazyType(lazyType) {
	try {
		return lazyType.init(lazyType.payload);
	} catch (error) {
		if (!isPromiseLike(error)) throw error;
		await error;
		return lazyType.init(lazyType.payload);
	}
}
/**
* Invokes the server components a layout renders, so the error-path layout
* probe sees an HTTP access fallback thrown below the layout's own function
* body. The real RSC render remains authoritative.
*/
async function probeReactServerSubtree(node, options = {}) {
	const maxDepth = options.maxDepth ?? DEFAULT_SUBTREE_PROBE_MAX_DEPTH;
	const maxNodes = options.maxNodes ?? DEFAULT_SUBTREE_PROBE_MAX_NODES;
	let visitedNodes = 0;
	const enterProbeNode = (depth) => {
		if (depth > maxDepth) throw new AppPageSubtreeProbeLimitError("App page layout subtree probe exceeded max depth");
		visitedNodes += 1;
		if (visitedNodes > maxNodes) throw new AppPageSubtreeProbeLimitError("App page layout subtree probe exceeded max nodes");
	};
	const renderElementType = async (type, props, depth, wrapperDepth = 0) => {
		if (wrapperDepth > maxDepth) throw new AppPageSubtreeProbeLimitError("App page layout subtree probe exceeded max depth");
		if (isReactClientReference(type)) return false;
		if (isUnknownFunction(type)) {
			await visit(type(props), depth + 1);
			return true;
		}
		const memoType = readReactMemoType(type);
		if (memoType) return renderElementType(memoType.innerType, props, depth, wrapperDepth + 1);
		const lazyType = readReactLazyType(type);
		if (lazyType) return renderElementType(await resolveReactLazyType(lazyType), props, depth, wrapperDepth + 1);
		const forwardRefRender = readReactForwardRefRender(type);
		if (forwardRefRender) {
			await visit(forwardRefRender(props, null), depth + 1);
			return true;
		}
		return false;
	};
	const visit = async (value, depth) => {
		enterProbeNode(depth);
		if (value == null || typeof value === "boolean" || typeof value === "number") return;
		if (typeof value === "string" || typeof value === "bigint") return;
		if (isPromiseLike(value)) {
			await visit(await value, depth);
			return;
		}
		if (Array.isArray(value)) {
			for (const child of value) await visit(child, depth + 1);
			return;
		}
		if (isIterable(value) && !isProbeReactElement(value)) throw new AppPageSubtreeProbeUnsupportedIterableError();
		if (!isProbeReactElement(value)) return;
		if (value.type === Fragment || typeof value.type === "string") {
			await visit(value.props.children, depth + 1);
			return;
		}
		if (await renderElementType(value.type, value.props, depth)) return;
		await visit(value.props.children, depth + 1);
	};
	await visit(node, 0);
}
//#endregion
export { probeReactServerSubtree };
