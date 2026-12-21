import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { SCRIPT_MODULE_ID_RE, parseProgram, walkAst } from "./ast-utils.js";
import { NODE_MODULES_PATH_RE, stripViteModuleQuery } from "../utils/path.js";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
//#region src/plugins/styled-jsx.ts
const STYLED_JSX_IMPORT_RE = /^styled-jsx(?:\/.*)?$/;
const STYLED_JSX_RUNTIME_IDS = ["styled-jsx", "styled-jsx/style"];
const STYLED_JSX_SOURCE_RE = /(?:<style\b|from\s+["']styled-jsx\/css["']|require\s*\(\s*["']styled-jsx\/css["']\s*\))/;
const STYLED_JSX_CSS_RE = /(?:from\s+["']styled-jsx\/css["']|require\s*\(\s*["']styled-jsx\/css["']\s*\))/;
function hasStyledJsxTag(source, id) {
	const cleanId = stripViteModuleQuery(id);
	const extension = path.extname(cleanId);
	const lang = extension === ".ts" || extension === ".mts" || extension === ".cts" ? "ts" : "tsx";
	let ast;
	try {
		ast = parseProgram(source, { lang });
	} catch {
		return false;
	}
	let found = false;
	walkAst(ast, (node) => {
		if (found) return false;
		if (node.type === "JSXOpeningElement") {
			const name = node.name;
			if (name.type === "JSXIdentifier" && name.name === "style") {
				if (node.attributes.some((attribute) => {
					if (attribute.type !== "JSXAttribute") return false;
					return attribute.name.type === "JSXIdentifier" && attribute.name.name === "jsx";
				})) {
					found = true;
					return false;
				}
			}
		}
	});
	return found;
}
function createProjectRequire(projectRoot) {
	return createRequire(path.join(projectRoot, "package.json"));
}
function resolveNextPackageJson(projectRoot) {
	try {
		return toSlash(createProjectRequire(projectRoot).resolve("next/package.json"));
	} catch {
		return null;
	}
}
function parserOptions(id) {
	const extension = path.extname(stripViteModuleQuery(id));
	if (extension === ".ts" || extension === ".tsx") return {
		syntax: "typescript",
		tsx: extension === ".tsx",
		decorators: true
	};
	return {
		syntax: "ecmascript",
		jsx: true
	};
}
function createStyledJsxPlugin(initialProjectRoot, options = {}) {
	let projectRoot = initialProjectRoot;
	let development = false;
	let nextPackageJson;
	let nextRequire;
	let compilerPromise = null;
	const importModule = options.importModule ?? ((url) => import(url));
	function getNextPackageJson() {
		if (nextPackageJson === void 0) nextPackageJson = resolveNextPackageJson(projectRoot);
		return nextPackageJson;
	}
	function getNextRequire() {
		if (nextRequire === void 0) {
			const packageJson = getNextPackageJson();
			nextRequire = packageJson ? createRequire(packageJson) : null;
		}
		return nextRequire;
	}
	async function getCompiler() {
		if (!compilerPromise) {
			const requireFromNext = getNextRequire();
			if (!requireFromNext) throw new Error("[vinext] styled-jsx requires an installed next package so vinext can use its matching compiler.");
			const compilerPath = requireFromNext.resolve("next/dist/build/swc");
			compilerPromise = importModule(pathToFileURL(compilerPath).href).then(async (compiler) => {
				await compiler.loadBindings();
				return compiler;
			});
		}
		return compilerPromise;
	}
	return {
		name: "vinext:styled-jsx",
		enforce: "pre",
		configResolved(config) {
			development = config.command === "serve";
			if (config.root !== projectRoot) {
				projectRoot = config.root;
				nextPackageJson = void 0;
				nextRequire = void 0;
				compilerPromise = null;
			}
			const clientOptimizeDeps = config.environments.client?.optimizeDeps;
			const requireFromNext = development && clientOptimizeDeps ? getNextRequire() : null;
			if (!clientOptimizeDeps || !requireFromNext) return;
			for (const id of STYLED_JSX_RUNTIME_IDS) {
				const include = `next > ${id}`;
				if (clientOptimizeDeps.include?.includes(include)) continue;
				try {
					requireFromNext.resolve(id);
				} catch {
					continue;
				}
				(clientOptimizeDeps.include ??= []).push(include);
			}
		},
		resolveId: {
			filter: { id: STYLED_JSX_IMPORT_RE },
			async handler(source, _importer, resolveOptions) {
				const packageJson = getNextPackageJson();
				if (development && packageJson && this.environment.name === "client") return this.resolve(source, packageJson, {
					...resolveOptions,
					skipSelf: true
				});
				try {
					return getNextRequire()?.resolve(source) ?? null;
				} catch {}
				try {
					return createProjectRequire(projectRoot).resolve(source);
				} catch {
					return null;
				}
			}
		},
		transform: {
			filter: {
				id: {
					include: SCRIPT_MODULE_ID_RE,
					exclude: NODE_MODULES_PATH_RE
				},
				code: STYLED_JSX_SOURCE_RE
			},
			async handler(source, id) {
				if (NODE_MODULES_PATH_RE.test(stripViteModuleQuery(id))) return null;
				const hasStyledJsxCss = STYLED_JSX_CSS_RE.test(source);
				const hasStyledJsxElement = !hasStyledJsxCss && hasStyledJsxTag(source, id);
				if (!hasStyledJsxCss && !hasStyledJsxElement) return null;
				if (!getNextRequire()) throw new Error("[vinext] styled-jsx requires an installed next package so vinext can use its matching compiler.");
				const result = await (await getCompiler()).transform(source, {
					filename: stripViteModuleQuery(id),
					sourceMaps: true,
					module: { type: "es6" },
					styledJsx: { useLightningcss: false },
					jsc: {
						parser: parserOptions(id),
						transform: {
							react: {
								runtime: "automatic",
								development,
								useBuiltins: true
							},
							optimizer: { simplify: false }
						}
					}
				});
				return {
					code: result.code,
					map: result.map ?? null
				};
			}
		}
	};
}
//#endregion
export { createStyledJsxPlugin };
