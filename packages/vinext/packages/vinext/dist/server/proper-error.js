//#region src/server/proper-error.ts
function isPlainObject(value) {
	if (Object.prototype.toString.call(value) !== "[object Object]") return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === null || Object.prototype.hasOwnProperty.call(prototype, "isPrototypeOf");
}
/** JSON.stringify that replaces circular references with "[Circular]". */
function safeStringifyLite(value) {
	const seen = /* @__PURE__ */ new WeakSet();
	return JSON.stringify(value, (_key, nested) => {
		if (typeof nested === "object" && nested !== null) {
			if (seen.has(nested)) return "[Circular]";
			seen.add(nested);
		}
		return nested;
	});
}
function isError(value) {
	return typeof value === "object" && value !== null && "name" in value && "message" in value;
}
/** Turn a thrown value into an Error, as Next.js does before reporting it. */
function getProperError(error) {
	if (isError(error)) return error;
	if (process.env.NODE_ENV === "development") {
		if (typeof error === "undefined") return /* @__PURE__ */ new Error("An undefined error was thrown, see here for more info: https://nextjs.org/docs/messages/threw-undefined");
		if (error === null) return /* @__PURE__ */ new Error("A null error was thrown, see here for more info: https://nextjs.org/docs/messages/threw-undefined");
	}
	return new Error(isPlainObject(error) ? safeStringifyLite(error) : String(error));
}
//#endregion
export { getProperError };
