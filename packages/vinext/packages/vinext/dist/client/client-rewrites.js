import { isExternalUrl } from "../utils/external-url.js";
//#region src/client/client-rewrites.ts
function isClientHasCondition(condition) {
	switch (condition.type) {
		case "host":
		case "query": return true;
		case "cookie":
		case "header": return false;
		default: return false;
	}
}
function toClientRewrite(rewrite) {
	const clientHas = rewrite.has?.filter(isClientHasCondition);
	const hasServerOnlyCondition = rewrite.has?.some((condition) => !isClientHasCondition(condition)) ?? false;
	const common = {
		source: rewrite.source,
		has: clientHas?.length ? clientHas : void 0,
		locale: rewrite.locale,
		basePath: rewrite.basePath
	};
	if (isExternalUrl(rewrite.destination) || (rewrite.missing?.length ?? 0) > 0 || hasServerOnlyCondition) return {
		...common,
		requiresServerEvaluation: true
	};
	return {
		source: rewrite.source,
		destination: rewrite.destination,
		has: common.has,
		locale: rewrite.locale,
		basePath: rewrite.basePath
	};
}
function toClientRewrites(rewrites) {
	return {
		beforeFiles: rewrites.beforeFiles.map(toClientRewrite),
		afterFiles: rewrites.afterFiles.map(toClientRewrite),
		fallback: rewrites.fallback.map(toClientRewrite)
	};
}
//#endregion
export { isClientHasCondition, toClientRewrites };
