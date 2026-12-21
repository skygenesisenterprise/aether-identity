import { runOutsideRequestScopes } from "../shims/internal/als-registry.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
//#region src/server/server-reference-loader.ts
/**
* Keep server-reference module evaluation out of the request that first
* names the module.
*
* React resolves every server reference it decodes through
* `@vitejs/plugin-rsc`'s `globalThis.__vite_rsc_server_require__`, which
* imports the referenced module on first use. Some references are resolved
* only once the action consumes them — promise and async-iterable arguments,
* and the encrypted closure captures an inline action decrypts in its own
* body — so they load inside the caller's request, past the loads the action
* dispatcher already runs outside it. A dynamic `import()` carries
* AsyncLocalStorage into the module's top-level evaluation, so module-scope
* `cookies()`/`headers()` would capture that caller's request for every later
* caller in the isolate. Next.js evaluates action modules outside the request
* store, where those calls throw.
*/
const ISOLATED = Symbol.for("vinext.serverReferenceRequire.isolated");
/** Wrap plugin-rsc's server-reference loader once; must run after it is installed. */
function isolateServerReferenceLoads() {
	const load = globalThis.__vite_rsc_server_require__;
	if (typeof load !== "function" || ISOLATED in load) return;
	const shared = /* @__PURE__ */ new WeakMap();
	const isolated = (id) => {
		const ctx = getRequestExecutionContext();
		const loaded = runOutsideRequestScopes(() => load(id));
		if (!(loaded instanceof Promise)) return loaded;
		let promise = shared.get(loaded);
		if (!promise) {
			promise = shareIsolatePromise(loaded, ctx);
			shared.set(loaded, promise);
		}
		return promise;
	};
	Object.defineProperty(isolated, ISOLATED, { value: true });
	globalThis.__vite_rsc_server_require__ = isolated;
}
//#endregion
export { isolateServerReferenceLoads };
