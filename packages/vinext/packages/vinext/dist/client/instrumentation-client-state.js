//#region src/client/instrumentation-client-state.ts
const VINEXT_CLIENT_INSTRUMENTATION_HOOKS = Symbol.for("vinext.client.instrumentationHooks");
function normalizeClientInstrumentationHooks(hooks) {
	return Object.values(hooks).some((value) => typeof value === "function") ? hooks : null;
}
function setClientInstrumentationHooks(hooks) {
	Reflect.set(globalThis, VINEXT_CLIENT_INSTRUMENTATION_HOOKS, hooks);
	return hooks;
}
function getClientInstrumentationHooks() {
	return Reflect.get(globalThis, VINEXT_CLIENT_INSTRUMENTATION_HOOKS) ?? null;
}
function notifyAppRouterTransitionStart(href, navigationType) {
	getClientInstrumentationHooks()?.onRouterTransitionStart?.(href, navigationType);
}
//#endregion
export { getClientInstrumentationHooks, normalizeClientInstrumentationHooks, notifyAppRouterTransitionStart, setClientInstrumentationHooks };
