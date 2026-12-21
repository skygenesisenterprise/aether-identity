import { HTTPAccessErrorFallback } from "./http-access-error-fallback.js";
import React from "react";
//#region src/shims/default-unauthorized.tsx
/**
* Ported from Next.js's built-in default unauthorized component:
*   https://github.com/vercel/next.js/blob/canary/packages/next/src/client/components/builtin/unauthorized.tsx
*
* Rendered when `unauthorized()` is called and no `app/unauthorized.tsx`
* boundary catches it.
*/
function DefaultUnauthorized() {
	return React.createElement(HTTPAccessErrorFallback, {
		status: 401,
		message: "You're not authorized to access this page."
	});
}
//#endregion
export { DefaultUnauthorized as default };
