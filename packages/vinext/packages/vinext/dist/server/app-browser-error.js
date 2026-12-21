import { isUnknownRecord } from "../utils/record.js";
import { isNavigationSignalError } from "../utils/navigation-signal.js";
import { isBailoutToCSRError } from "../shims/navigation-errors.js";
//#region src/server/app-browser-error.ts
function getErrorBoundaryProps(errorInfo) {
	if (!isUnknownRecord(errorInfo.errorBoundary)) return {};
	const props = errorInfo.errorBoundary.props;
	return isUnknownRecord(props) ? props : {};
}
function isImplicitRootErrorBoundary(errorInfo) {
	return getErrorBoundaryProps(errorInfo).isImplicitRootErrorBoundary === true;
}
function isRootErrorBoundary(errorInfo) {
	const props = getErrorBoundaryProps(errorInfo);
	if (props.isGlobalErrorBoundary === true) return true;
	return props.isImplicitRootErrorBoundary === true && props.wrapsGlobalErrorBoundary !== true;
}
function logCaughtError(error, errorInfo) {
	console.error(error);
	if (errorInfo?.componentStack) console.error("The above error occurred in a React component:\n" + errorInfo.componentStack);
}
function reportGlobalError(error) {
	if (typeof globalThis.reportError === "function") {
		globalThis.reportError(error);
		return;
	}
	console.error(error);
}
function coerceError(value) {
	if (isNavigationSignalError(value)) return value;
	if (typeof value === "object" && value !== null && "name" in value && "message" in value) return value;
	return new Error(String(value));
}
function createOnUncaughtError(options = {}) {
	return (error) => {
		reportGlobalError(options.coerceToError ? coerceError(error) : error);
	};
}
function createProdOnCaughtError(onImplicitRootError) {
	return (error, errorInfo) => {
		if (isNavigationSignalError(error)) return;
		if (isImplicitRootErrorBoundary(errorInfo)) {
			onImplicitRootError(error, errorInfo);
			return;
		}
		logCaughtError(error, errorInfo);
	};
}
function createDevOnCaughtError(onCaughtError, onImplicitRootError, onRootErrorBoundaryCatch) {
	return (error, errorInfo) => {
		if (!isNavigationSignalError(error) && isRootErrorBoundary(errorInfo)) onRootErrorBoundaryCatch?.();
		if (isImplicitRootErrorBoundary(errorInfo)) {
			onImplicitRootError(error, errorInfo);
			return;
		}
		onCaughtError(error, errorInfo);
	};
}
function createProdOnRecoverableError(onReportedError) {
	return (error) => {
		const cause = error instanceof Error && error.cause !== void 0 ? error.cause : error;
		if (isBailoutToCSRError(cause)) return;
		onReportedError();
		reportGlobalError(cause);
	};
}
//#endregion
export { createDevOnCaughtError, createOnUncaughtError, createProdOnCaughtError, createProdOnRecoverableError };
