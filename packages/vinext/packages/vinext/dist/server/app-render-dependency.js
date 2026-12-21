import { isPromiseLike } from "../utils/promise.js";
import { Fragment, createElement, isValidElement, use } from "react";
import { jsx } from "react/jsx-runtime";
//#region src/server/app-render-dependency.tsx
const REACT_CLIENT_REFERENCE = Symbol.for("react.client.reference");
const REACT_FORWARD_REF = Symbol.for("react.forward_ref");
const REACT_LAZY = Symbol.for("react.lazy");
const REACT_MEMO = Symbol.for("react.memo");
/** Whether `component` is a "use client" export seen from the RSC environment. */
function isAppClientReference(component) {
	return component?.$$typeof === REACT_CLIENT_REFERENCE;
}
function isReactOwnedAppComponent(component) {
	const candidate = component;
	if (candidate?.$$typeof === REACT_MEMO || candidate?.$$typeof === REACT_LAZY || candidate?.$$typeof === REACT_FORWARD_REF) return false;
	return typeof candidate !== "function" || candidate.$$typeof === REACT_CLIENT_REFERENCE || candidate.prototype?.isReactComponent != null;
}
/**
* `mapError` replaces an error thrown by a CSS-wrapped export's inner
* component, which renders after this call returns. The caller maps the
* errors this call throws or rejects with.
*/
function invokeAppComponent(component, props, mapError) {
	return invokeAppComponentObserved(component, props, mapError, void 0);
}
/**
* Like `invokeAppComponent()`. `onSettled` hears of a value returned
* synchronously; the caller reports a promise result or a thrown error.
*/
function invokeAppComponentObserved(component, props, mapError, onSettled) {
	const candidate = component;
	if (candidate.$$typeof === REACT_MEMO && candidate.type) return invokeAppComponentObserved(candidate.type, props, mapError, onSettled);
	if (candidate.$$typeof === REACT_LAZY && candidate._init) return invokeAppComponentObserved(candidate._init(candidate._payload), props, mapError, onSettled);
	if (candidate.$$typeof === REACT_FORWARD_REF && candidate.render) {
		const result = candidate.render(props, void 0);
		if (!isPromiseLike(result)) onSettled?.();
		return result;
	}
	if (isReactOwnedAppComponent(candidate)) {
		onSettled?.();
		return createElement(candidate, props);
	}
	const result = candidate(props);
	return isPromiseLike(result) ? result : invokeCssWrappedComponent(result, props, mapError, onSettled);
}
/**
* `invokeAppComponent()`, with every error the component throws or rejects
* with replaced by `mapError(error)`, including its CSS-wrapped inner one's.
* `onSettled` hears once how the component, or that inner one, ended.
*/
function invokeAppComponentMappingErrors(component, props, mapError, onSettled) {
	const fail = (error) => {
		if (isAppRenderSuspension(error)) return error;
		const mapped = mapError(error);
		onSettled?.({ error: mapped });
		return mapped;
	};
	try {
		const result = invokeAppComponentObserved(component, props, mapError, onSettled);
		return isPromiseLike(result) ? trackAppComponentResult(result, fail, onSettled) : result;
	} catch (error) {
		throw fail(error);
	}
}
/**
* Records how `result` settles on the promise itself, as React's thenables
* do, with `fail(error)` as a rejection's reason. Flight then reads that
* outcome rather than tracking the promise, so the result reaches it in the
* same tick as an unmapped one. A promise chained with `.then()` resolves a
* tick later, which costs a large page about a tenth more render work.
*/
function trackAppComponentResult(result, fail, onSettled) {
	const thenable = result;
	if (thenable.status !== void 0) return Promise.resolve(result).then((value) => {
		onSettled?.();
		return value;
	}, (error) => {
		throw fail(error);
	});
	thenable.status = "pending";
	thenable.then((value) => {
		thenable.status = "fulfilled";
		thenable.value = value;
		onSettled?.();
	}, (error) => {
		thenable.status = "rejected";
		thenable.reason = fail(error);
	});
	return thenable;
}
/**
* Whether `elementProps` are what `createElement(type, props)` produces: the
* same values, plus any `type.defaultProps` for keys that are `undefined`.
* Defaulted values aren't read again, since a default can be a getter.
*/
function isElementOfProps(elementProps, props, defaultProps) {
	const keys = new Set(Object.keys(props));
	const defaulted = /* @__PURE__ */ new Set();
	for (const key in defaultProps) if (props[key] === void 0) {
		keys.add(key);
		defaulted.add(key);
	}
	return Object.keys(elementProps).length === keys.size && [...keys].every((key) => Object.hasOwn(elementProps, key) && (defaulted.has(key) || Object.is(elementProps[key], props[key])));
}
/**
* `@vitejs/plugin-rsc` wraps a server component export whose module imports
* CSS (`__vite_rsc_wrap_css__`). The wrapper returns
* `<><Css /><Component {...props} /></>`, so a component vinext invokes
* directly renders as an element with its props after all. React's dev build
* serializes an element's props as debug info and calls `then` on `params`
* and `searchParams`, which counts as reading them. Invoke the inner
* component from an element without props instead, as for an export without
* CSS.
*/
function invokeCssWrappedComponent(result, props, mapError, onSettled) {
	const wrapped = readCssWrappedComponent(result, props);
	if (!wrapped) {
		onSettled?.();
		return result;
	}
	const { component, componentProps, css } = wrapped;
	function CssWrappedComponent() {
		return mapError ? invokeAppComponentMappingErrors(component, componentProps, mapError, onSettled) : invokeAppComponent(component, componentProps);
	}
	CssWrappedComponent.displayName = component.displayName ?? component.name;
	return createElement(Fragment, null, css, createElement(CssWrappedComponent));
}
/** The parts of `result`, if it's a CSS-wrapped export's element for `props`. */
function readCssWrappedComponent(result, props) {
	if (!isValidElement(result) || result.type !== Fragment || result.key !== null) return null;
	const children = result.props.children;
	if (!Array.isArray(children) || children.length !== 2) return null;
	const [css, inner] = children;
	if (!isValidElement(inner) || typeof inner.type !== "function" || inner.key !== null) return null;
	const component = inner.type;
	if (!isElementOfProps(inner.props, props, component.defaultProps)) return null;
	return {
		component,
		componentProps: inner.props,
		css
	};
}
function createAppRenderDependency() {
	let released = false;
	let resolve;
	return {
		promise: new Promise((promiseResolve) => {
			resolve = promiseResolve;
		}),
		release() {
			if (released) return;
			released = true;
			resolve();
		}
	};
}
function createAppPageRenderDependency() {
	const initialization = createAppRenderDependency();
	let resultDependencies = [];
	return {
		...initialization,
		get resultDependencies() {
			return resultDependencies;
		},
		setResultDependencies(dependencies) {
			resultDependencies = dependencies;
		}
	};
}
function isAppRenderSuspension(error) {
	if (isPromiseLike(error)) return true;
	return error instanceof Error && error.message.startsWith("Suspense Exception: This is not a real error!");
}
function renderAfterAppDependencies(children, dependencies) {
	if (dependencies.length === 0) return children;
	const pendingDependencies = Promise.all(dependencies.map((dependency) => dependency.promise));
	function AwaitAppRenderDependencies() {
		use(pendingDependencies);
		return children;
	}
	return /* @__PURE__ */ jsx(AwaitAppRenderDependencies, {});
}
function renderAppComponentWithDependencyBarrier(component, props, dependency, mapError, onSettled) {
	function AppComponentDependencyBarrier() {
		try {
			const result = mapError ? invokeAppComponentMappingErrors(component, props, mapError, onSettled) : invokeAppComponent(component, props);
			if (isPromiseLike(result)) {
				const release = () => dependency.release();
				result.then(release, release);
				return result;
			}
			dependency.release();
			return result;
		} catch (error) {
			if (!isAppRenderSuspension(error)) dependency.release();
			throw error;
		}
	}
	return createElement(AppComponentDependencyBarrier);
}
//#endregion
export { createAppPageRenderDependency, createAppRenderDependency, invokeAppComponent, invokeAppComponentMappingErrors, isAppClientReference, isAppRenderSuspension, isReactOwnedAppComponent, renderAfterAppDependencies, renderAppComponentWithDependencyBarrier };
