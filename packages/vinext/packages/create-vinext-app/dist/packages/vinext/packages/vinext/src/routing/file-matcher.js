//#region ../vinext/src/routing/file-matcher.ts
const DEFAULT_PAGE_EXTENSIONS = [
	"tsx",
	"ts",
	"jsx",
	"js"
];
function normalizePageExtensions(pageExtensions) {
	if (!Array.isArray(pageExtensions) || pageExtensions.length === 0) return [...DEFAULT_PAGE_EXTENSIONS];
	const filtered = pageExtensions.filter((ext) => typeof ext === "string").map((ext) => ext.trim().replace(/^\.+/, "")).filter((ext) => ext.length > 0);
	return filtered.length > 0 ? [...filtered] : [...DEFAULT_PAGE_EXTENSIONS];
}
//#endregion
export { DEFAULT_PAGE_EXTENSIONS, normalizePageExtensions };
