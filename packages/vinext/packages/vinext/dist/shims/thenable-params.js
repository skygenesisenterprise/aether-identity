import { createPprFallbackShellSuspensePromiseForState, getPprFallbackShellState } from "./ppr-fallback-shell.js";
import { isOwnPropertyCheck, isWellKnownProperty } from "./internal/thenable-well-known-properties.js";
//#region src/shims/thenable-params.ts
function hasParamProperty(obj, prop) {
	return Object.prototype.hasOwnProperty.call(obj, prop);
}
const paramsState = /* @__PURE__ */ new WeakMap();
function getParamsState(value) {
	return value !== null && typeof value === "object" ? paramsState.get(value) : void 0;
}
/** Serialize backing values without reading a framework fallback-key proxy. */
function getFallbackParamsSnapshot(value) {
	const state = getParamsState(value);
	return state?.fallbackShellState ? Promise.resolve(state.plain) : void 0;
}
/** Reattach only framework metadata; argument values always come from the decoder. */
function restoreThenableParams(decoded, original) {
	const state = getParamsState(original);
	return createThenableParams(decoded, state?.observer, state?.fallbackShellState ?? null);
}
function observeParamKeys(observer, keys) {
	if (observer) observer.observeParamAccess(keys);
}
function observeAllParamKeys(observer, plain) {
	observeParamKeys(observer, Object.keys(plain));
}
function observeReadableParamKeys(observer, plain) {
	observeParamKeys(observer, Object.keys(plain).filter((key) => !isWellKnownProperty(key)));
}
function isPromiseContinuation(prop) {
	return prop === "then" || prop === "catch" || prop === "finally";
}
/**
* Build a proxy around `plain` that preserves fallback-key suspension.
* This is the value `await params` resolves to during fallback-shell
* prerendering. Known params are readable synchronously; fallback params
* suspend (throw a hanging promise) only when actually accessed.
*
* The handler is typed as `ProxyHandler<T>` and no cast is needed because
* the target is already `plain: T`.
*/
function createResolvedParamsProxy(plain, fallbackParamNames, observer, getFallbackShellPromise) {
	if (!fallbackParamNames || fallbackParamNames.size === 0) return plain;
	function isFallbackParam(prop) {
		return typeof prop === "string" && fallbackParamNames !== null && fallbackParamNames.has(prop);
	}
	return new Proxy(plain, {
		get(_target, prop, _receiver) {
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			if (!isWellKnownProperty(prop) && hasParamProperty(plain, prop)) {
				if (isFallbackParam(prop)) {
					const p = getFallbackShellPromise();
					if (p) throw p;
				}
				return Reflect.get(plain, prop);
			}
			return Reflect.get(plain, prop);
		},
		getOwnPropertyDescriptor(_target, prop) {
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			if (!isWellKnownProperty(prop) && hasParamProperty(plain, prop)) {
				if (isFallbackParam(prop)) return {
					configurable: true,
					enumerable: true,
					get() {
						const p = getFallbackShellPromise();
						if (p) throw p;
					}
				};
				return {
					configurable: true,
					enumerable: true,
					value: Reflect.get(plain, prop),
					writable: true
				};
			}
			return Reflect.getOwnPropertyDescriptor(plain, prop);
		},
		has(_target, prop) {
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			return Reflect.has(plain, prop) || !isWellKnownProperty(prop) && hasParamProperty(plain, prop);
		},
		ownKeys() {
			observeReadableParamKeys(observer, plain);
			return Reflect.ownKeys(plain).filter((prop) => !isWellKnownProperty(prop));
		}
	});
}
/**
* Wrap a `Promise<T>` with a proxy that also exposes param properties for
* synchronous access. TypeScript cannot prove this hybrid shape statically,
* so the single `as ThenableParams<T>` cast is isolated here.
*/
function createThenableParamsProxy(promise, handler) {
	return new Proxy(promise, handler);
}
function makeThenableParams(obj, observer) {
	return createThenableParams(obj, observer, getPprFallbackShellState());
}
function createThenableParams(obj, observer, fallbackShellState) {
	const plain = { ...obj };
	const fallbackParamNames = fallbackShellState && Object.keys(plain).some((key) => fallbackShellState.fallbackParamNames.has(key)) ? fallbackShellState.fallbackParamNames : null;
	let fallbackShellPromise = null;
	let fallbackShellPromiseController = null;
	function getFallbackShellPromise() {
		if (!fallbackParamNames || !fallbackShellState) return null;
		if (fallbackShellPromise && fallbackShellPromiseController === fallbackShellState.abortController) return fallbackShellPromise;
		fallbackShellPromiseController = fallbackShellState.abortController;
		fallbackShellPromise = createPprFallbackShellSuspensePromiseForState(fallbackShellState, "`params`");
		return fallbackShellPromise;
	}
	const resolvedParams = createResolvedParamsProxy(plain, fallbackParamNames, observer, getFallbackShellPromise);
	const promise = Promise.resolve(resolvedParams);
	function isFallbackParam(prop) {
		return typeof prop === "string" && (fallbackParamNames?.has(prop) ?? false);
	}
	const params = createThenableParamsProxy(promise, {
		get(target, prop, receiver) {
			if (isPromiseContinuation(prop)) {
				if (prop === "then") observer?.observeThenRead?.();
				const value = Reflect.get(target, prop, receiver);
				if (typeof value !== "function") return value;
				return (...args) => {
					if (prop !== "then") observer?.observeThenRead?.();
					if (!fallbackParamNames) try {
						observeAllParamKeys(observer, plain);
					} catch (error) {
						return Reflect.apply(value, Promise.reject(error), args);
					}
					return Reflect.apply(value, target, args);
				};
			}
			if (prop === "reason" && Object.hasOwn(target, prop)) return Reflect.get(target, prop);
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			if (!isWellKnownProperty(prop) && hasParamProperty(plain, prop)) {
				if (isFallbackParam(prop)) {
					const p = getFallbackShellPromise();
					if (p) throw p;
				}
				return Reflect.get(plain, prop);
			}
			const value = Reflect.get(target, prop, receiver);
			if (typeof value !== "function") return value;
			return value.bind(isOwnPropertyCheck(prop) ? receiver : target);
		},
		getOwnPropertyDescriptor(target, prop) {
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			if (!isWellKnownProperty(prop) && hasParamProperty(plain, prop)) {
				if (isFallbackParam(prop)) return {
					configurable: true,
					enumerable: true,
					get() {
						const p = getFallbackShellPromise();
						if (p) throw p;
					}
				};
				return {
					configurable: true,
					enumerable: true,
					value: Reflect.get(plain, prop),
					writable: true
				};
			}
			return Reflect.getOwnPropertyDescriptor(target, prop);
		},
		has(target, prop) {
			if (typeof prop === "string" && !isWellKnownProperty(prop)) observeParamKeys(observer, [prop]);
			return Reflect.has(target, prop) || !isWellKnownProperty(prop) && hasParamProperty(plain, prop);
		},
		ownKeys() {
			observeReadableParamKeys(observer, plain);
			return Reflect.ownKeys(plain).filter((prop) => !isWellKnownProperty(prop));
		},
		set(target, prop, value) {
			return Reflect.set(target, prop, value);
		}
	});
	paramsState.set(params, {
		plain,
		observer,
		fallbackShellState: fallbackParamNames ? fallbackShellState : null
	});
	return params;
}
//#endregion
export { getFallbackParamsSnapshot, makeThenableParams, restoreThenableParams };
