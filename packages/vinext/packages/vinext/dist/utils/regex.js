//#region src/utils/regex.ts
function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
const EXACT_REGEXP_SOURCE_RE = /^\^((?:\\[.*+?^${}()|[\]\\/]|[^.*+?^${}()|[\]\\])*)\$$/;
/**
* Return the literal a RegExp matches when it is just `^literal$` (as built
* from `escapeRegExp`), or null for any other pattern.
*/
function exactRegExpLiteral(pattern) {
	if (pattern.flags !== "") return null;
	const body = EXACT_REGEXP_SOURCE_RE.exec(pattern.source)?.[1];
	return body === void 0 ? null : body.replace(/\\(.)/g, "$1");
}
//#endregion
export { escapeRegExp, exactRegExpLiteral };
