import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { SCRIPT_MODULE_ID_RE, mayContainDynamicImport, parseProgram, scriptParserLanguage, staticStringValue, walkAst } from "./ast-utils.js";
import { canonicalizeFilePath, isPathInsideOrEqual, stripViteModuleQuery } from "../utils/path.js";
import { isServerEnvironment } from "./environment.js";
import { packageNameFromSpecifier } from "../utils/package-name.js";
import fs from "node:fs";
//#region src/plugins/pages-node-externals.ts
const FRAMEWORK_PACKAGES = /* @__PURE__ */ new Set([
	"@vitejs/plugin-react",
	"@vitejs/plugin-rsc",
	"react",
	"react-dom",
	"react-server-dom-webpack",
	"scheduler",
	"vite",
	"vinext"
]);
function canonicalFile(id) {
	return canonicalizeFilePath(stripViteModuleQuery(id));
}
function findPackageJson(file) {
	let directory = path.dirname(file);
	while (true) {
		const candidate = path.join(directory, "package.json");
		if (fs.existsSync(candidate)) return candidate;
		const parent = path.dirname(directory);
		if (parent === directory || path.basename(directory) === "node_modules") return null;
		directory = parent;
	}
}
function canNodeImport(file) {
	const extension = path.extname(file);
	if (extension === ".mjs") return true;
	if (extension !== ".js") return false;
	const packageJson = findPackageJson(file);
	if (!packageJson) return false;
	try {
		return JSON.parse(fs.readFileSync(packageJson, "utf8")).type === "module";
	} catch {
		return false;
	}
}
function matchesAlias(id, aliases) {
	return Object.keys(aliases).some((alias) => id === alias || id.startsWith(`${alias}/`));
}
function moduleDependencySpecifiers(code, id) {
	let ast;
	try {
		ast = parseProgram(code, { lang: scriptParserLanguage(id) ?? "jsx" });
	} catch {
		return [];
	}
	const specifiers = [];
	const seen = /* @__PURE__ */ new Set();
	const addStaticSource = (source) => {
		const specifier = staticStringValue(source);
		if (specifier === null || seen.has(specifier)) return;
		seen.add(specifier);
		specifiers.push(specifier);
	};
	for (const statement of ast.body) if (statement.type === "ImportDeclaration" || statement.type === "ExportNamedDeclaration" || statement.type === "ExportAllDeclaration") {
		if (statement.type === "ImportDeclaration" && statement.importKind === "type") continue;
		if (statement.type !== "ImportDeclaration" && statement.exportKind === "type") continue;
		addStaticSource(statement.source);
	}
	if (!mayContainDynamicImport(code)) return specifiers;
	const visitDynamicImports = (node) => {
		if (node.type === "ImportExpression") addStaticSource(node.source);
	};
	for (const statement of ast.body) walkAst(statement, visitDynamicImports);
	return specifiers;
}
/**
* Externalize native ESM dependencies reached from Pages Router files.
*
* Next.js and Vite both resolve ESM imports through the package's `import`
* condition. Keeping a native ESM entry external preserves that condition at
* runtime and avoids traversing implementation-only dynamic imports during the
* server build. A `.js` entry in a CommonJS package is deliberately left in
* Vite's graph: Node cannot import it as ESM, while Rolldown can bundle the
* selected `import` export just like Turbopack.
*/
function createPagesNodeExternalsPlugin(options) {
	const pagesOwnedModulesByEnvironment = /* @__PURE__ */ new Map();
	const pagesOwnedModulesFor = (environmentName) => {
		let modules = pagesOwnedModulesByEnvironment.get(environmentName);
		if (!modules) {
			modules = /* @__PURE__ */ new Set();
			pagesOwnedModulesByEnvironment.set(environmentName, modules);
		}
		return modules;
	};
	return {
		name: "vinext:pages-node-externals",
		apply: "build",
		enforce: "pre",
		applyToEnvironment(environment) {
			return options.isEnabled() && options.getPagesDir() !== null && isServerEnvironment(environment);
		},
		transform: {
			filter: { id: {
				include: SCRIPT_MODULE_ID_RE,
				exclude: /\/node_modules\//
			} },
			async handler(code, id) {
				const environment = this.environment;
				if (!options.isEnabled() || !environment || environment.name === "client") return null;
				const pagesDir = options.getPagesDir();
				if (!pagesDir) return null;
				const cleanId = canonicalFile(id);
				if (!path.isAbsolute(cleanId) || cleanId.includes("/node_modules/")) return null;
				const pagesOwnedModules = pagesOwnedModulesFor(environment.name);
				if (!isPathInsideOrEqual(canonicalFile(pagesDir), cleanId) && !pagesOwnedModules.has(cleanId)) return null;
				pagesOwnedModules.add(cleanId);
				for (const specifier of moduleDependencySpecifiers(code, cleanId)) {
					const resolved = await this.resolve(specifier, id, { skipSelf: true });
					if (!resolved || resolved.external) continue;
					const resolvedFile = canonicalFile(resolved.id);
					if (path.isAbsolute(resolvedFile) && !resolvedFile.includes("/node_modules/")) pagesOwnedModules.add(resolvedFile);
				}
				return null;
			}
		},
		resolveId: {
			filter: { id: /^(?:\.\.?\/|(?![./\\]|[a-zA-Z][\w+.-]*:)[\w@])/ },
			async handler(id, importer) {
				const environment = this.environment;
				if (!options.isEnabled() || !environment || environment.name === "client" || !importer) return null;
				const pagesDir = options.getPagesDir();
				if (!pagesDir) return null;
				const pagesOwnedModules = pagesOwnedModulesFor(environment.name);
				const cleanImporter = canonicalFile(importer);
				if (!(path.isAbsolute(cleanImporter) && (isPathInsideOrEqual(canonicalFile(pagesDir), cleanImporter) || pagesOwnedModules.has(cleanImporter)))) return null;
				if (id.startsWith(".")) {
					const resolved = await this.resolve(id, importer, { skipSelf: true });
					if (resolved && !resolved.external) {
						const resolvedFile = canonicalFile(resolved.id);
						if (path.isAbsolute(resolvedFile) && !resolvedFile.includes("/node_modules/")) pagesOwnedModules.add(resolvedFile);
					}
					return null;
				}
				const packageName = packageNameFromSpecifier(id);
				if (!packageName || FRAMEWORK_PACKAGES.has(packageName) || id === "next" || id.startsWith("next/") || id.startsWith("vinext/") || id.startsWith("@vinext/") || options.getBundledPackages().has(packageName)) return null;
				if (matchesAlias(id, options.getAliases()) || matchesAlias(id, options.getTsconfigAliases()) || Object.hasOwn(options.getTsconfigExactAliases(), id)) {
					const aliased = await this.resolve(id, importer, { skipSelf: true });
					if (aliased && !aliased.external) {
						const aliasedFile = canonicalFile(aliased.id);
						if (path.isAbsolute(aliasedFile) && !aliasedFile.includes("/node_modules/")) pagesOwnedModules.add(aliasedFile);
					}
					return null;
				}
				const resolved = await this.resolve(id, importer, { skipSelf: true });
				if (!resolved || resolved.external) return null;
				const resolvedFile = canonicalFile(resolved.id);
				if (!path.isAbsolute(resolvedFile)) return null;
				if (!resolvedFile.includes("/node_modules/")) {
					pagesOwnedModules.add(resolvedFile);
					return null;
				}
				if (!canNodeImport(resolvedFile)) return null;
				const rootImporter = path.join(options.getRoot(), "__vinext_external_resolve__.js");
				const rootResolved = await this.resolve(id, rootImporter, { skipSelf: true });
				if (!rootResolved || rootResolved.external || canonicalFile(rootResolved.id) !== resolvedFile) return null;
				return {
					id,
					external: true
				};
			}
		}
	};
}
//#endregion
export { createPagesNodeExternalsPlugin };
