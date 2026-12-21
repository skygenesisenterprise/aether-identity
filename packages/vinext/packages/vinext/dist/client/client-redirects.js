import { isClientHasCondition } from "./client-rewrites.js";
//#region src/client/client-redirects.ts
function toClientRedirect(redirect) {
	const hasServerOnlyCondition = (redirect.has?.some((condition) => !isClientHasCondition(condition)) ?? false) || (redirect.missing?.some((condition) => !isClientHasCondition(condition)) ?? false);
	const clientHas = redirect.has?.filter(isClientHasCondition);
	const clientMissing = redirect.missing?.filter(isClientHasCondition);
	const common = {
		source: redirect.source,
		has: clientHas?.length ? clientHas : void 0,
		missing: clientMissing?.length ? clientMissing : void 0,
		locale: redirect.locale,
		basePath: redirect.basePath,
		defaultLocaleVariant: redirect.defaultLocaleVariant
	};
	if (hasServerOnlyCondition) return {
		...common,
		requiresServerEvaluation: true
	};
	return {
		...common,
		destination: redirect.destination,
		permanent: redirect.permanent
	};
}
function toClientRedirects(redirects) {
	return redirects.map(toClientRedirect);
}
//#endregion
export { toClientRedirects };
