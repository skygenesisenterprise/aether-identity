import { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { builtinModules } from "node:module";
//#region src/utils/package-name.ts
const BUILTIN_MODULES = new Set(builtinModules.flatMap((name) => name.startsWith("node:") ? [name, name.slice(5)] : [name, `node:${name}`]));
const BARE_PACKAGE_SPECIFIER_RE = /^(?:(?<scoped>@[A-Za-z0-9._~-]+\/[A-Za-z0-9._~-]+)|(?<unscoped>[A-Za-z0-9_~-][A-Za-z0-9._~-]*))(?:\/[^?#]*)?$/;
/**
* Extract the npm package name from a bare package specifier.
*
* Relative and absolute paths, package imports, URL/virtual schemes, malformed
* scoped names, and Node builtins are not npm package references.
*/
function packageNameFromSpecifier(specifier) {
	const match = BARE_PACKAGE_SPECIFIER_RE.exec(specifier);
	const packageName = match?.groups?.scoped ?? match?.groups?.unscoped ?? null;
	if (!packageName || BUILTIN_MODULES.has(packageName)) return null;
	return packageName;
}
/**
* Turbopack's "foreign code" condition: a module under node_modules whose
* package is not in the (Turbopack) transpile list. Next.js skips its
* app-code transforms, such as next/dynamic, for foreign code.
*/
function isForeignNodeModule(id, transpiledPackages) {
	const normalizedId = toSlash(id);
	if (!normalizedId.includes("/node_modules/")) return false;
	return !transpiledPackages.some((packageName) => normalizedId.includes(`/node_modules/${packageName}/`));
}
//#endregion
export { BARE_PACKAGE_SPECIFIER_RE, isForeignNodeModule, packageNameFromSpecifier };
