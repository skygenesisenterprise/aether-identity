//#region src/shims/client-hook-error.ts
/**
* Shared error helper for client-only hooks called in Server Components.
*
* Used by `.react-server.ts` shim variants to provide a clear, actionable
* error message when a developer forgets the "use client" directive.
*
* @see https://github.com/cloudflare/vinext/issues/834
*/
function buildClientHookErrorMessage(hookName) {
	return `${hookName} only works in Client Components. Add the "use client" directive at the top of the file to use it. Read more: https://nextjs.org/docs/messages/react-client-hook-in-server-component`;
}
function throwClientHookError(hookName) {
	throw new Error(buildClientHookErrorMessage(hookName));
}
const clientHookPattern = /\b(useState|useEffect|useReducer|useRef|useContext|useLayoutEffect|useInsertionEffect|useSyncExternalStore|useTransition|useImperativeHandle|useDeferredValue|useActionState|useOptimistic|useEffectEvent)\b.*is not a function/;
/** Rewrites that TypeError into the actionable message, like Next.js's formatServerError. */
function rewriteClientHookError(error) {
	const match = error.message.match(clientHookPattern);
	if (!match) return;
	const message = buildClientHookErrorMessage(match[1]);
	try {
		if (error.stack) {
			const lines = error.stack.split("\n");
			lines[0] = message;
			error.stack = lines.join("\n");
		}
		error.message = message;
	} catch {}
}
//#endregion
export { buildClientHookErrorMessage, rewriteClientHookError, throwClientHookError };
