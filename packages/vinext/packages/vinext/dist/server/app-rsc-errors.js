import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { logRequestError } from "./request-error-log.js";
import { rewriteClientHookError } from "../shims/client-hook-error.js";
import { resolveAppPageSpecialError } from "./app-page-execution.js";
import { isAppRenderAbortError } from "./app-render-abort-error.js";
import { getProperError } from "./proper-error.js";
//#region src/server/app-rsc-errors.ts
const ORIGINAL_SERVER_ERROR = Symbol.for("vinext.originalServerError");
function hasDigest(error) {
	return Boolean(error && typeof error === "object" && "digest" in error);
}
const BAILOUT_TO_CSR_DIGEST = "BAILOUT_TO_CLIENT_SIDE_RENDERING";
const DYNAMIC_SERVER_USAGE_DIGEST = "DYNAMIC_SERVER_USAGE";
/**
* vinext's mirror of Next.js's `getDigestForWellKnownError`: returns the digest
* string only when the error is a genuine control-flow signal — a redirect,
* notFound/HTTP-access fallback, bail-out-to-client-side-rendering, or
* dynamic-server-usage throw. Any other digest (e.g. a hashed digest stamped on
* a real error, or an obfuscated digest transported from a nested boundary)
* returns undefined so the caller still reports it as a real error. Mere
* presence of a `digest` field is NOT enough — that conflation swallowed a class
* of server render errors with no instrumentation/telemetry.
*/
function getDigestForWellKnownError(error) {
	if (!hasDigest(error)) return;
	const digest = String(error.digest);
	if (isNavigationSignalError(error) || digest === BAILOUT_TO_CSR_DIGEST || digest === DYNAMIC_SERVER_USAGE_DIGEST) return digest;
}
/**
* Next.js hashes a thrown string as is, and other values once they are an
* Error (packages/next/src/server/app-render/create-error-handler.tsx).
*/
function getThrownValueDigest(error) {
	if (typeof error === "string") return errorDigest(error);
	const properError = getProperError(error);
	return errorDigest(properError.message + (properError.stack || ""));
}
/**
* djb2 hash matching Next.js's string-hash package for RSC error digests.
*/
function errorDigest(input) {
	let hash = 5381;
	for (let i = input.length - 1; i >= 0; i--) hash = hash * 33 ^ input.charCodeAt(i);
	return (hash >>> 0).toString();
}
/**
* The message React 19.3's production Flight client gives a Server Components
* error in the browser (minified error #441). Sanitized errors that vinext
* serializes itself, such as the error passed to app/global-error, use the
* same text so they read the same as errors React reconstructs.
*/
const PRODUCTION_SERVER_COMPONENTS_ERROR_MESSAGE = "Minified React error #441; visit https://react.dev/errors/441 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
function sanitizeErrorForClient(error, nodeEnv = process.env.NODE_ENV) {
	if (resolveAppPageSpecialError(error)) return error;
	if (nodeEnv !== "production") return error;
	const sanitized = /* @__PURE__ */ new Error(PRODUCTION_SERVER_COMPONENTS_ERROR_MESSAGE);
	sanitized.digest = hasDigest(error) ? String(error.digest) : getThrownValueDigest(error);
	Object.defineProperty(sanitized, ORIGINAL_SERVER_ERROR, {
		configurable: false,
		enumerable: false,
		value: error,
		writable: false
	});
	return sanitized;
}
function createRscOnErrorHandler(options) {
	let loggedPrerenderErrors;
	const loggedErrors = options.loggedErrors ?? /* @__PURE__ */ new WeakSet();
	const wasLogged = (error) => {
		if (typeof error !== "object" && typeof error !== "function" || error === null) return false;
		if (loggedErrors.has(error)) return true;
		loggedErrors.add(error);
		return false;
	};
	return (error) => {
		const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
		const reportableError = error && typeof error === "object" && ORIGINAL_SERVER_ERROR in error ? Reflect.get(error, ORIGINAL_SERVER_ERROR) : error;
		if (typeof reportableError === "string") return hasDigest(error) ? String(error.digest) : errorDigest(reportableError);
		if (isAppRenderAbortError(error) || isAppRenderAbortError(reportableError)) return;
		const wellKnownDigest = getDigestForWellKnownError(error) ?? getDigestForWellKnownError(reportableError);
		if (wellKnownDigest !== void 0) return wellKnownDigest;
		if (nodeEnv !== "production" && error instanceof Error && error.message.includes("Only plain objects, and a few built-ins, can be passed to Client Components")) {
			console.error("[vinext] RSC serialization error: a non-plain object was passed from a Server Component to a Client Component.\n\nCommon causes:\n  * Passing a module namespace (import * as X) directly as a prop.\n    Unlike Next.js (webpack), Vite produces real ESM module namespace objects\n    which are not serializable. Fix: pass individual values instead,\n    e.g. <Comp value={module.value} />\n  * Passing a class instance (new Foo()) as a prop.\n    Fix: convert to a plain object, e.g. { id: foo.id, name: foo.name }\n  * Passing a Date, Map, or Set. Use .toISOString(), [...map.entries()], etc.\n  * Passing Object.create(null). Use { ...obj } to restore a prototype.\n\nOriginal error:", error.message);
			return;
		}
		const thrownHasDigest = hasDigest(error);
		const properError = getProperError(reportableError);
		const digest = thrownHasDigest ? String(error.digest) : errorDigest(properError.message + (properError.stack || ""));
		if (!hasDigest(properError) && (properError !== reportableError || options.attachDigest !== false)) try {
			Object.assign(properError, { digest });
		} catch {}
		if (nodeEnv !== "production") rewriteClientHookError(properError);
		if (options.requestInfo && options.errorContext) options.reportRequestError(properError, options.requestInfo, options.errorContext);
		if (process.env.VINEXT_PRERENDER === "1" && error) {
			if (!loggedPrerenderErrors?.has(reportableError)) {
				(loggedPrerenderErrors ??= /* @__PURE__ */ new Set()).add(reportableError);
				const route = options.requestInfo?.path ?? options.errorContext?.routePath ?? "<unknown>";
				console.error(`[vinext] Error prerendering route ${JSON.stringify(route)}:`, reportableError);
			}
		} else if (!(reportableError !== error && thrownHasDigest) && !wasLogged(reportableError)) logRequestError("[vinext] Server render error:", properError);
		return digest;
	};
}
//#endregion
export { PRODUCTION_SERVER_COMPONENTS_ERROR_MESSAGE, createRscOnErrorHandler, errorDigest, getDigestForWellKnownError, hasDigest, sanitizeErrorForClient };
