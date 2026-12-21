"use client";
import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { handleAppNavigationFailure } from "../client/app-nav-failure-handler.js";
import { VINEXT_DEV_ERROR_RECOVERY_EVENT } from "../utils/dev-error-recovery-event.js";
import { decodeRedirectError, forbidden, isRedirectError, notFound, unauthorized } from "./navigation-errors.js";
import { consumeCaughtNotFoundBoundary, useCaughtNotFoundBoundary } from "./caught-not-found-boundaries.js";
import "./navigation-server.js";
import DefaultGlobalError from "./default-global-error.js";
import { isRedirectToCurrentUrl, useErrorBoundaryPathname, useErrorBoundaryRouter } from "./error-boundary-navigation.js";
import React from "react";
import { Fragment as Fragment$1, jsx, jsxs } from "react/jsx-runtime";
//#region src/shims/error-boundary.tsx
function SerializedErrorBoundary({ fallback: Fallback, error }) {
	const reconstructedError = Object.assign(new Error(error.message), {
		digest: error.digest,
		name: error.name ?? "Error",
		stack: error.stack
	});
	return /* @__PURE__ */ jsx(Fallback, {
		error: reconstructedError,
		reset: () => globalThis.location?.reload()
	});
}
function normalizeBoundaryResetKey(resetKey) {
	return resetKey === void 0 || resetKey === null || resetKey === "" ? null : resetKey;
}
function readBoundaryResetState(props) {
	return {
		previousPathname: props.pathname,
		previousResetKey: normalizeBoundaryResetKey(props.resetKey)
	};
}
function shouldResetSegmentBoundary(nextResetState, previousResetState) {
	return nextResetState.previousPathname !== previousResetState.previousPathname || normalizeBoundaryResetKey(nextResetState.previousResetKey) !== normalizeBoundaryResetKey(previousResetState.previousResetKey);
}
function addDevErrorRecoveryListener(listener) {
	if (typeof window === "undefined") return;
	window.addEventListener(VINEXT_DEV_ERROR_RECOVERY_EVENT, listener);
}
function removeDevErrorRecoveryListener(listener) {
	if (typeof window === "undefined") return;
	window.removeEventListener(VINEXT_DEV_ERROR_RECOVERY_EVENT, listener);
}
function HandleRedirect({ redirect, redirectType, reset, stopsSelfRedirect }) {
	const router = useErrorBoundaryRouter();
	React.useEffect(() => {
		if (stopsSelfRedirect && isRedirectToCurrentUrl(redirect)) {
			console.error("[vinext] redirect() resolved to the current URL — not following it, to prevent an infinite loop.");
			return;
		}
		React.startTransition(() => {
			if (redirectType === "push") router.push(redirect);
			else router.replace(redirect);
			reset();
		});
	}, [
		redirect,
		redirectType,
		reset,
		router,
		stopsSelfRedirect
	]);
	return null;
}
var RedirectErrorBoundary = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			redirect: null,
			redirectType: null,
			previousResetKey: normalizeBoundaryResetKey(props.resetKey)
		};
	}
	static getDerivedStateFromProps(props, state) {
		const resetKey = normalizeBoundaryResetKey(props.resetKey);
		if (resetKey === state.previousResetKey) return null;
		return {
			redirect: null,
			redirectType: null,
			previousResetKey: resetKey
		};
	}
	static getDerivedStateFromError(error) {
		if (isRedirectError(error)) {
			if ("handled" in error && error.handled) return {
				redirect: null,
				redirectType: null
			};
			const result = decodeRedirectError(error.digest);
			if (!result) throw error;
			return {
				redirect: result.url,
				redirectType: result.type
			};
		}
		throw error;
	}
	render() {
		const { redirect, redirectType } = this.state;
		if (redirect !== null && redirectType !== null) return /* @__PURE__ */ jsx(HandleRedirect, {
			redirect,
			redirectType,
			reset: () => this.setState({
				redirect: null,
				redirectType: null
			}),
			stopsSelfRedirect: this.props.resetKey !== void 0
		});
		return this.props.children;
	}
};
function RedirectBoundary({ children, resetKey }) {
	return /* @__PURE__ */ jsx(RedirectErrorBoundary, {
		resetKey,
		children
	});
}
/**
* Generic ErrorBoundary used to wrap route segments with error.tsx.
* This must be a client component since error boundaries use
* componentDidCatch / getDerivedStateFromError.
*/
var ErrorBoundaryInner = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			error: null,
			...readBoundaryResetState(props)
		};
	}
	static getDerivedStateFromProps(props, state) {
		const nextResetState = readBoundaryResetState(props);
		if (state.error && handleAppNavigationFailure(state.error.thrownValue)) return {
			error: null,
			...nextResetState
		};
		if (state.error && shouldResetSegmentBoundary(nextResetState, state)) return {
			error: null,
			...nextResetState
		};
		return {
			error: state.error,
			...nextResetState
		};
	}
	static getDerivedStateFromError(error) {
		if (isNavigationSignalError(error)) throw error;
		return { error: { thrownValue: error } };
	}
	handleDevErrorRecovery = () => {
		if (!this.state.error) return;
		this.setState({
			error: null,
			...readBoundaryResetState(this.props)
		});
	};
	componentDidMount() {
		addDevErrorRecoveryListener(this.handleDevErrorRecovery);
	}
	componentWillUnmount() {
		removeDevErrorRecoveryListener(this.handleDevErrorRecovery);
	}
	reset = () => {
		this.setState({ error: null });
	};
	render() {
		if (this.state.error) {
			const FallbackComponent = this.props.fallback;
			return /* @__PURE__ */ jsx(FallbackComponent, {
				error: this.state.error.thrownValue,
				reset: this.reset
			});
		}
		return this.props.children;
	}
};
function ErrorBoundary({ fallback, children, isGlobalErrorBoundary, resetKey }) {
	const pathname = useErrorBoundaryPathname();
	return /* @__PURE__ */ jsx(ErrorBoundaryInner, {
		pathname,
		resetKey,
		fallback,
		isGlobalErrorBoundary,
		children
	});
}
function GlobalErrorBoundary({ fallback, children, wrapsGlobalErrorBoundary }) {
	const pathname = useErrorBoundaryPathname();
	return /* @__PURE__ */ jsx(ErrorBoundaryInner, {
		pathname,
		fallback,
		isImplicitRootErrorBoundary: fallback === DefaultGlobalError,
		wrapsGlobalErrorBoundary,
		children
	});
}
/**
* Inner class component that catches notFound() errors and renders the
* not-found.tsx fallback. Resets when the pathname or the caller's segment
* reset key changes.
*
* The ErrorBoundary above re-throws notFound errors so they propagate up to this
* boundary. This must be placed above the ErrorBoundary in the component tree.
*/
var NotFoundBoundaryInner = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			notFound: props.initiallyNotFound === true,
			...readBoundaryResetState(props)
		};
	}
	componentDidMount() {
		if (this.props.initiallyNotFound === true) consumeCaughtNotFoundBoundary(this.props.caughtId);
	}
	static getDerivedStateFromProps(props, state) {
		const nextResetState = readBoundaryResetState(props);
		if (state.notFound && shouldResetSegmentBoundary(nextResetState, state)) return {
			notFound: false,
			...nextResetState
		};
		return {
			notFound: state.notFound,
			...nextResetState
		};
	}
	static getDerivedStateFromError(error) {
		if (error && typeof error === "object" && "digest" in error) {
			const digest = String(error.digest);
			if (digest === "NEXT_NOT_FOUND" || digest === "NEXT_HTTP_ERROR_FALLBACK;404") return { notFound: true };
		}
		throw error;
	}
	render() {
		if (this.state.notFound) return /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("meta", {
			name: "robots",
			content: "noindex"
		}), this.props.fallback] });
		return this.props.children;
	}
};
/**
* Fallback for a page-level access boundary whose file belongs to an ancestor
* layout. Rethrowing from the fallback hands the signal to the next boundary
* up, so that layout's copy renders in place of the layouts below it while the
* page-level boundary keeps the element shape sibling routes share.
*/
function HttpAccessFallbackPassthrough({ status }) {
	if (status === 403) forbidden();
	if (status === 401) unauthorized();
	notFound();
}
/**
* Wrapper that reads the current pathname and passes it to the inner class
* component.
*/
function NotFoundBoundary({ fallback, children, resetKey, caughtId }) {
	const pathname = useErrorBoundaryPathname();
	const initiallyNotFound = useCaughtNotFoundBoundary(caughtId);
	return /* @__PURE__ */ jsx(NotFoundBoundaryInner, {
		pathname,
		resetKey,
		fallback,
		caughtId,
		initiallyNotFound,
		children
	});
}
var ForbiddenBoundaryInner = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			forbidden: false,
			...readBoundaryResetState(props)
		};
	}
	static getDerivedStateFromProps(props, state) {
		const nextResetState = readBoundaryResetState(props);
		if (state.forbidden && shouldResetSegmentBoundary(nextResetState, state)) return {
			forbidden: false,
			...nextResetState
		};
		return {
			forbidden: state.forbidden,
			...nextResetState
		};
	}
	static getDerivedStateFromError(error) {
		if (error && typeof error === "object" && "digest" in error) {
			if (String(error.digest) === "NEXT_HTTP_ERROR_FALLBACK;403") return { forbidden: true };
		}
		throw error;
	}
	render() {
		if (this.state.forbidden) return /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("meta", {
			name: "robots",
			content: "noindex"
		}), this.props.fallback] });
		return this.props.children;
	}
};
function ForbiddenBoundary({ fallback, children, resetKey }) {
	const pathname = useErrorBoundaryPathname();
	return /* @__PURE__ */ jsx(ForbiddenBoundaryInner, {
		pathname,
		resetKey,
		fallback,
		children
	});
}
var UnauthorizedBoundaryInner = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			unauthorized: false,
			...readBoundaryResetState(props)
		};
	}
	static getDerivedStateFromProps(props, state) {
		const nextResetState = readBoundaryResetState(props);
		if (state.unauthorized && shouldResetSegmentBoundary(nextResetState, state)) return {
			unauthorized: false,
			...nextResetState
		};
		return {
			unauthorized: state.unauthorized,
			...nextResetState
		};
	}
	static getDerivedStateFromError(error) {
		if (error && typeof error === "object" && "digest" in error) {
			if (String(error.digest) === "NEXT_HTTP_ERROR_FALLBACK;401") return { unauthorized: true };
		}
		throw error;
	}
	render() {
		if (this.state.unauthorized) return /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("meta", {
			name: "robots",
			content: "noindex"
		}), this.props.fallback] });
		return this.props.children;
	}
};
function UnauthorizedBoundary({ fallback, children, resetKey }) {
	const pathname = useErrorBoundaryPathname();
	return /* @__PURE__ */ jsx(UnauthorizedBoundaryInner, {
		pathname,
		resetKey,
		fallback,
		children
	});
}
var DevRecoveryBoundary = class extends React.Component {
	constructor(props) {
		super(props);
		this.state = {
			error: null,
			previousResetKey: props.resetKey
		};
	}
	static getDerivedStateFromProps(props, state) {
		if (props.resetKey === state.previousResetKey) return null;
		return {
			error: null,
			previousResetKey: props.resetKey
		};
	}
	static getDerivedStateFromError(error) {
		if (isNavigationSignalError(error)) throw error;
		return { error: { thrownValue: error } };
	}
	handleDevErrorRecovery = () => {
		if (!this.state.error) return;
		this.setState({
			error: null,
			previousResetKey: this.props.resetKey
		});
	};
	componentDidMount() {
		addDevErrorRecoveryListener(this.handleDevErrorRecovery);
	}
	componentWillUnmount() {
		removeDevErrorRecoveryListener(this.handleDevErrorRecovery);
	}
	componentDidCatch() {
		this.props.onCatch?.(this.props.resetKey);
	}
	render() {
		if (this.state.error) return null;
		return this.props.children;
	}
};
//#endregion
export { DevRecoveryBoundary, ErrorBoundary, ErrorBoundaryInner, ForbiddenBoundary, ForbiddenBoundaryInner, GlobalErrorBoundary, HttpAccessFallbackPassthrough, NotFoundBoundary, NotFoundBoundaryInner, RedirectBoundary, RedirectErrorBoundary, SerializedErrorBoundary, UnauthorizedBoundary, UnauthorizedBoundaryInner };
