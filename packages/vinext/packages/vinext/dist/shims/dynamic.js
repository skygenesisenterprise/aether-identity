import { useIsAppRouterTree } from "./app-router-tree-context.js";
import { DynamicPreloadChunks } from "./dynamic-preload-chunks.js";
import React from "react";
//#region src/shims/dynamic.ts
/**
* next/dynamic shim
*
* SSR-safe dynamic imports. On the server, uses React.lazy so that
* renderToReadableStream suspends until the dynamically-imported component is
* available. On the client, also uses React.lazy for code splitting. As in
* the Next.js App Router, a Suspense boundary is added only for `ssr: false`
* or an explicit `loading` component. Other trees (Pages Router) keep it.
*
* Works in RSC, SSR, and client environments:
* - RSC: Uses React.lazy (available in React 19.x react-server).
*   Falls back to async component pattern if a future React version
*   strips lazy from react-server.
* - SSR: React.lazy (renderToReadableStream suspends)
* - Client: React.lazy (standard code splitting)
*
* Supports:
* - dynamic(import('./Component'))
* - dynamic(() => import('./Component'))
* - dynamic({ loader })
* - dynamic(() => import('./Component'), { loading: () => <Spinner /> })
* - dynamic(() => import('./Component'), { ssr: false })
*/
const noopRetry = () => {};
function createDynamicLoadingProps(overrides = {}) {
	return {
		error: null,
		isLoading: true,
		pastDelay: true,
		retry: noopRetry,
		timedOut: false,
		...overrides
	};
}
function hasDefaultExport(mod) {
	return (typeof mod === "object" || typeof mod === "function") && mod !== null && "default" in mod;
}
function normalizeLoader(loader) {
	if (typeof loader === "function") return loader;
	return () => loader;
}
function normalizeDynamicOptions(dynamicInput, options) {
	let normalizedOptions;
	if (dynamicInput instanceof Promise || typeof dynamicInput === "function") normalizedOptions = { loader: normalizeLoader(dynamicInput) };
	else normalizedOptions = dynamicInput;
	return {
		...normalizedOptions,
		...options
	};
}
function createLazyComponent(loader, share = (load) => load) {
	return React.lazy(() => share((async () => {
		const mod = await loader();
		if (hasDefaultExport(mod)) return mod;
		return { default: mod };
	})()));
}
const SHARE_ISOLATE_PROMISE_KEY = Symbol.for("vinext.shareIsolatePromise");
/**
* The server React.lazy is created once per dynamic() call, so every request
* in the isolate renders the same load. On Workers, the request that starts it
* owns its I/O; if that request is canceled first, the load never settles and
* every later render of the component hangs. The server installs
* `shareIsolatePromise` on a global symbol, which keeps the starting request
* alive until the load settles, without this shim importing request state.
*/
const shareServerLoad = (load) => {
	const share = globalThis[SHARE_ISOLATE_PROMISE_KEY];
	return share ? share(load) : load;
};
function useRetryableLazyComponent(loader, initialLazyComponent) {
	const [LazyComponent, setLazyComponent] = React.useState(() => initialLazyComponent);
	const [retryKey, setRetryKey] = React.useState(0);
	return {
		LazyComponent,
		retry: React.useCallback(() => {
			setLazyComponent(() => createLazyComponent(loader));
			setRetryKey((key) => key + 1);
		}, [loader]),
		retryKey
	};
}
function createElementWithProps(Component, props) {
	return React.createElement(Component, props);
}
/**
* Lightweight error boundary that renders the loading component with the error
* when a dynamic() loader rejects, as the Pages Router's react-loadable does by
* passing `error` to `loading`. App Router trees never get it: Next.js's App
* Router next/dynamic is React.lazy inside Suspense with no boundary of its own,
* so loader and render errors reach the nearest error.tsx.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/lazy-dynamic/loadable.tsx
*
* Lazily created because React.Component is not available in the RSC environment
* (server components use a slimmed-down React that doesn't include class components).
*/
let DynamicErrorBoundary;
function getDynamicErrorBoundary() {
	if (DynamicErrorBoundary) return DynamicErrorBoundary;
	if (!React.Component) return null;
	DynamicErrorBoundary = class extends React.Component {
		constructor(props) {
			super(props);
			this.state = {
				error: null,
				resetKey: props.resetKey
			};
		}
		static getDerivedStateFromProps(props, state) {
			if (props.resetKey !== state.resetKey) return {
				error: null,
				resetKey: props.resetKey
			};
			return null;
		}
		static getDerivedStateFromError(error) {
			return { error: error instanceof Error ? error : new Error(String(error)) };
		}
		render() {
			if (this.state.error) return React.createElement(this.props.fallback, createDynamicLoadingProps({
				isLoading: false,
				error: this.state.error,
				retry: this.props.retry
			}));
			return this.props.children;
		}
	};
	return DynamicErrorBoundary;
}
const isServer = typeof window === "undefined";
/**
* The element tree around an SSR-enabled dynamic() component. The client
* renders empty slots where the server renders the preload chunks, so both
* sides render the same shape and useId values inside the dynamic component
* match on hydration.
*
* Match Next.js App Router Loadable: the component only gets a Suspense
* boundary when it has a `loading` component. Without one, the lazy component
* suspends up to the nearest parent boundary, so the server shell waits for
* the import instead of flushing an empty boundary and streaming the
* component in after first paint. Other trees always get the boundary.
*
* React hoists the preload links out of place, but a hoisted <link> right
* after a text node leaves a `<!-- -->` separator behind. Next.js avoids it by
* hinting scripts with ReactDOM.preload(), which renders nothing. vinext
* renders real modulepreload links (preloadModule() drops the nonce and
* fetchPriority), so they go where text rarely precedes them: first inside the
* boundary, or after the content when there is no boundary (a component whose
* output ends in text still gets a separator after it). Stylesheets stay
* before the boundary: a precedence stylesheet inside it makes React outline
* the boundary even when its content is already resolved, and rendering them
* ahead of the content keeps their nonce when the content links the same CSS.
* A dynamic component with CSS right after text therefore still gets the
* separator.
*/
function createDynamicBoundary(fallback, content, preloadModuleIds, hasBoundary) {
	const preloadChunks = (assets) => isServer ? React.createElement(DynamicPreloadChunks, {
		moduleIds: preloadModuleIds,
		assets
	}) : null;
	if (!hasBoundary) return React.createElement(React.Fragment, null, preloadChunks("styles"), content, preloadChunks("scripts"));
	return React.createElement(React.Fragment, null, preloadChunks("styles"), React.createElement(React.Suspense, { fallback }, preloadChunks("scripts"), content));
}
/**
* Retained for the Pages Router render pipeline, which calls this before
* rendering. Dynamic imports now use React.lazy, so there is no
* separate preload work to await.
*/
function flushPreloads() {
	return Promise.resolve([]);
}
function dynamic(dynamicInput, options) {
	const normalizedOptions = normalizeDynamicOptions(dynamicInput, options);
	const { loader: dynamicLoader, loadableGenerated, loading: LoadingComponent, ssr = true } = normalizedOptions;
	if (dynamicLoader && typeof dynamicLoader === "object" && !(dynamicLoader instanceof Promise)) throw new Error("next/dynamic loader maps are not supported by vinext");
	const loader = dynamicLoader ? normalizeLoader(dynamicLoader) : () => Promise.resolve(() => null);
	const generatedModules = loadableGenerated?.modules;
	const optionModules = normalizedOptions.modules;
	const configuredModules = generatedModules ?? optionModules;
	const preloadModuleIds = typeof configuredModules === "function" ? Object.keys(configuredModules()) : configuredModules;
	if (!ssr) {
		if (isServer) {
			const SSRFalse = (_props) => LoadingComponent ? React.createElement(LoadingComponent, createDynamicLoadingProps()) : null;
			SSRFalse.displayName = "DynamicSSRFalse";
			return SSRFalse;
		}
		const InitialLazyComponent = createLazyComponent(loader);
		const ClientSSRFalse = (props) => {
			const isAppRouterTree = useIsAppRouterTree();
			const [mounted, setMounted] = React.useState(false);
			const { LazyComponent, retry, retryKey } = useRetryableLazyComponent(loader, InitialLazyComponent);
			React.useEffect(() => setMounted(true), []);
			if (!mounted) return LoadingComponent ? React.createElement(LoadingComponent, createDynamicLoadingProps({ retry })) : null;
			const fallback = LoadingComponent ? React.createElement(LoadingComponent, createDynamicLoadingProps({ retry })) : null;
			const lazyElement = createElementWithProps(LazyComponent, props);
			let content = lazyElement;
			if (LoadingComponent && !isAppRouterTree) {
				const ErrorBoundary = getDynamicErrorBoundary();
				if (ErrorBoundary) content = React.createElement(ErrorBoundary, {
					fallback: LoadingComponent,
					retry,
					resetKey: retryKey
				}, lazyElement);
			}
			return React.createElement(React.Suspense, { fallback }, content);
		};
		ClientSSRFalse.displayName = "DynamicClientSSRFalse";
		return ClientSSRFalse;
	}
	if (isServer) {
		if (typeof React.lazy !== "function") {
			const AsyncServerDynamic = async (props) => {
				const mod = await loader();
				return createElementWithProps("default" in mod ? mod.default : mod, props);
			};
			AsyncServerDynamic.displayName = "DynamicAsyncServer";
			return AsyncServerDynamic;
		}
		const LazyServer = createLazyComponent(loader, shareServerLoad);
		const ServerDynamic = (props) => {
			const isAppRouterTree = useIsAppRouterTree();
			const fallback = LoadingComponent ? React.createElement(LoadingComponent, createDynamicLoadingProps()) : null;
			const lazyElement = createElementWithProps(LazyServer, props);
			let content = lazyElement;
			if (LoadingComponent && !isAppRouterTree) {
				const ErrorBoundary = getDynamicErrorBoundary();
				if (ErrorBoundary) content = React.createElement(ErrorBoundary, {
					fallback: LoadingComponent,
					retry: noopRetry,
					resetKey: 0
				}, lazyElement);
			}
			return createDynamicBoundary(fallback, content, preloadModuleIds, LoadingComponent != null || !isAppRouterTree);
		};
		ServerDynamic.displayName = "DynamicServer";
		return ServerDynamic;
	}
	const InitialLazyComponent = createLazyComponent(loader);
	const ClientDynamic = (props) => {
		const { LazyComponent, retry, retryKey } = useRetryableLazyComponent(loader, InitialLazyComponent);
		const isAppRouterTree = useIsAppRouterTree();
		const fallback = LoadingComponent ? React.createElement(LoadingComponent, createDynamicLoadingProps({ retry })) : null;
		const lazyElement = createElementWithProps(LazyComponent, props);
		let content = lazyElement;
		if (LoadingComponent && !isAppRouterTree) {
			const ErrorBoundary = getDynamicErrorBoundary();
			if (ErrorBoundary) content = React.createElement(ErrorBoundary, {
				fallback: LoadingComponent,
				retry,
				resetKey: retryKey
			}, lazyElement);
		}
		return createDynamicBoundary(fallback, content, preloadModuleIds, LoadingComponent != null || !isAppRouterTree);
	};
	ClientDynamic.displayName = "DynamicClient";
	return ClientDynamic;
}
function noSSR(LoadableInitializer, loadableOptions) {
	delete loadableOptions.webpack;
	delete loadableOptions.modules;
	if (!isServer) return LoadableInitializer(loadableOptions);
	const Loading = loadableOptions.loading;
	const NoSSR = () => React.createElement(Loading, {
		error: null,
		isLoading: true,
		pastDelay: false,
		timedOut: false
	});
	NoSSR.displayName = "NoSSR";
	return NoSSR;
}
//#endregion
export { dynamic as default, flushPreloads, noSSR };
