import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { SCRIPT_MODULE_ID_RE, booleanLiteralValue, parseProgram, scriptParserLanguage, stringLiteralValue, walkAst } from "./ast-utils.js";
import { magicStringTransformResult } from "./transform-result.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { readdir, realpath, stat } from "node:fs/promises";
import MagicString from "magic-string";
//#region src/plugins/require-context.ts
function createRequireContextPlugin() {
	const watchedContexts = /* @__PURE__ */ new WeakMap();
	return {
		name: "vinext:require-context",
		enforce: "pre",
		transform: {
			filter: {
				id: SCRIPT_MODULE_ID_RE,
				code: /\brequire\b[\s\S]*\.context/
			},
			async handler(code, id) {
				const transformed = await transformRequireContext(code, id);
				const contextsForEnvironment = watchedContexts.get(this.environment) ?? /* @__PURE__ */ new Map();
				watchedContexts.set(this.environment, contextsForEnvironment);
				if (!transformed) {
					contextsForEnvironment.delete(id);
					return null;
				}
				contextsForEnvironment.set(id, transformed.contexts);
				for (const context of transformed.contexts) this.addWatchFile(context.directory);
				return {
					code: transformed.code,
					map: transformed.map
				};
			}
		},
		hotUpdate({ type, file, modules }) {
			const contextsForEnvironment = watchedContexts.get(this.environment);
			if (!contextsForEnvironment) return;
			for (const module of modules) if (module.id != null) contextsForEnvironment.delete(module.id);
			if (type === "update") return;
			const normalizedFile = toSlash(file);
			const affectedModules = new Set(modules);
			let addedImporter = false;
			for (const [id, contexts] of contextsForEnvironment) {
				if (!contexts.some((context) => matchesWatchedContext(normalizedFile, context))) continue;
				const module = this.environment.moduleGraph.getModuleById(id);
				if (!module || affectedModules.has(module)) continue;
				affectedModules.add(module);
				addedImporter = true;
			}
			return addedImporter ? [...affectedModules] : void 0;
		}
	};
}
const CONTEXT_CALL_SPACE = String.raw`[\s\u0085\u200b]`;
const LINE_TERMINATOR = String.raw`[\n\r\u2028\u2029]`;
const CONTEXT_PROPERTY = String.raw`(?:c|\\u(?:0063|\{0*63\}))(?:o|\\u(?:006f|\{0*6f\}))(?:n|\\u(?:006e|\{0*6e\}))(?:t|\\u(?:0074|\{0*74\}))(?:e|\\u(?:0065|\{0*65\}))(?:x|\\u(?:0078|\{0*78\}))(?:t|\\u(?:0074|\{0*74\}))`;
const CONTEXT_MEMBER_PREFIX = String.raw`(?:\.|\*\/|(?:\/\/|<!--|-->)[^\n\r\u2028\u2029]*${LINE_TERMINATOR})${CONTEXT_CALL_SPACE}*`;
const COMMENT_OPENER = String.raw`\/[*/]|<!--|-->`;
/**
* Cheap pre-parse gate for {@link transformRequireContext}. The transform only
* rewrites a `.context` member call whose first argument is a string literal,
* so the source must contain `.`, `context`, then — after optional closing
* parens of a `(require.context)` callee and an optional `?.` — a `(` followed
* by optional opening parens and a quote. TypeScript type arguments
* (`context<T>(...)`) are not scanned: any `<` after `context` keeps the parse.
*
* The transform filter admits every module that mentions both `require` and
* `.context` (React, TypeScript, ...), and parsing multi-MB dependencies that
* can never contain a matching call dominated this plugin's cost. The gate
* errs toward over-matching: a false positive costs one redundant parse,
* whereas a false negative would silently skip a real `require.context` call.
* Comments therefore count as a match instead of being scanned, and the match
* starts at `context` and looks back for the `.`. Every repetition then covers
* only whitespace and parens next to one `context`, so the scan stays linear.
*/
const REQUIRE_CONTEXT_CALL_PRESCAN = new RegExp(String.raw`${CONTEXT_PROPERTY}(?<=${CONTEXT_MEMBER_PREFIX}${CONTEXT_PROPERTY})(?:${CONTEXT_CALL_SPACE}|\))*(?:\?\.${CONTEXT_CALL_SPACE}*)?(?:<|${COMMENT_OPENER}|\((?:${CONTEXT_CALL_SPACE}|\()*(?:["']|${COMMENT_OPENER}))`, "i");
function _mayContainRequireContextCall(code) {
	return REQUIRE_CONTEXT_CALL_PRESCAN.test(code);
}
async function transformRequireContext(code, id) {
	if (!REQUIRE_CONTEXT_CALL_PRESCAN.test(code)) return null;
	const lang = scriptParserLanguage(id);
	let ast;
	try {
		ast = parseProgram(code, { lang });
	} catch {
		return null;
	}
	const calls = collectRequireContextCalls(ast);
	if (calls.length === 0) return null;
	const output = new MagicString(code);
	const importOffset = findImportInsertionOffset(ast);
	const imports = [];
	const contexts = [];
	let bindingPrefix = "__vinext_require_context";
	while (code.includes(bindingPrefix)) bindingPrefix += "_";
	for (const [callIndex, call] of calls.entries()) {
		const resolved = await resolveContextModules(id, call, bindingPrefix, callIndex);
		contexts.push(resolved.context);
		for (const module of resolved.modules) imports.push(`import * as ${module.binding} from ${JSON.stringify(module.specifier)};`);
		output.overwrite(call.range.start, call.range.end, buildReplacement(call, resolved.modules));
	}
	if (imports.length > 0) {
		const importBlock = `${importOffset > 0 ? "\n" : ""}${imports.join("\n")}\n`;
		output.appendLeft(importOffset, importBlock);
	}
	return {
		...magicStringTransformResult(output),
		contexts
	};
}
function collectRequireContextCalls(ast) {
	const calls = [];
	walkAst(ast, (node) => {
		const parsed = parseRequireContextCall(node);
		if (parsed) {
			calls.push(parsed);
			return false;
		}
	});
	return calls;
}
function findImportInsertionOffset(ast) {
	let offset = ast.hashbang?.end ?? 0;
	for (const statement of ast.body) {
		if (statement.type !== "ExpressionStatement" || typeof statement.directive !== "string") break;
		offset = statement.end;
	}
	return offset;
}
function parseRequireContextCall(node) {
	if (node.type !== "CallExpression") return null;
	const callee = node.callee;
	if (callee.type !== "MemberExpression" || callee.computed === true || callee.optional === true) return null;
	if (!isPropertyNamed(callee.property, "context")) return null;
	if (!isRequireExpression(callee.object)) return null;
	const args = node.arguments;
	const dir = stringLiteralValue(args[0]);
	if (dir == null || !(dir.startsWith("./") || dir.startsWith("../"))) return null;
	let recursive = true;
	if (args.length >= 2) {
		const value = booleanLiteralValue(args[1]);
		if (value == null) return null;
		recursive = value;
	}
	let pattern = "";
	let flags = "";
	if (args.length >= 3) {
		const regex = regexLiteralValue(args[2]);
		if (regex == null) return null;
		pattern = regex.pattern;
		flags = regex.flags;
	} else if (args.length > 3) return null;
	return {
		range: node,
		dir,
		recursive,
		pattern,
		flags
	};
}
function isRequireExpression(value) {
	let node = value;
	while (true) {
		if (node.type === "Identifier") return node.name === "require";
		if (node.type === "TSAsExpression" || node.type === "TSSatisfiesExpression") {
			node = node.expression;
			continue;
		}
		if (node.type === "TSNonNullExpression") {
			node = node.expression;
			continue;
		}
		if (node.type === "ParenthesizedExpression") {
			node = node.expression;
			continue;
		}
		return false;
	}
}
function isPropertyNamed(value, name) {
	return value.type === "Identifier" && value.name === name;
}
function regexLiteralValue(value) {
	if (value.type !== "Literal" || !("regex" in value)) return null;
	return value.regex;
}
function buildReplacement(call, modules) {
	const base = JSON.stringify(stripTrailingSlash(call.dir));
	const entries = modules.map((module) => `${JSON.stringify(module.key)}: ${module.binding}`);
	return [
		"(() => {",
		`  const __base = ${base};`,
		`  const __map = Object.assign(Object.create(null), {${entries.join(",")}});`,
		`  const __keys = ${JSON.stringify(modules.map((module) => module.key))};`,
		"  const __ctx = (__key) => {",
		"    if (__key in __map) return __map[__key];",
		"    const __err = new Error('Cannot find module \\'' + __key + '\\'');",
		"    __err.code = 'MODULE_NOT_FOUND';",
		"    throw __err;",
		"  };",
		"  __ctx.keys = () => __keys.slice();",
		"  __ctx.resolve = (__key) => __key;",
		`  __ctx.id = __base;`,
		"  return __ctx;",
		"})()"
	].join("\n");
}
async function resolveContextModules(id, call, bindingPrefix, callIndex) {
	const importer = toSlash(stripViteModuleQuery(id));
	const directory = path.resolve(path.dirname(importer), call.dir);
	const context = {
		directory,
		recursive: call.recursive,
		pattern: call.pattern,
		flags: filterFlags(call.flags)
	};
	const regexp = call.pattern ? new RegExp(call.pattern, context.flags) : null;
	const accepted = [];
	for (const candidate of await listContextFiles(directory, call.recursive)) {
		const key = `./${candidate}`;
		if (regexp && !regexp.test(key)) continue;
		accepted.push({
			key,
			specifier: `${stripTrailingSlash(call.dir)}/${candidate}`
		});
	}
	accepted.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
	return {
		context,
		modules: accepted.map((entry, index) => ({
			...entry,
			binding: `${bindingPrefix}_${callIndex}_${index}`
		}))
	};
}
async function listContextFiles(directory, recursive) {
	const files = [];
	const ancestorRealPaths = /* @__PURE__ */ new Set();
	async function walk(currentDirectory, prefix) {
		let realDirectory;
		let entries;
		try {
			realDirectory = await realpath(currentDirectory);
			entries = await readdir(currentDirectory, { withFileTypes: true });
		} catch (error) {
			const code = error.code;
			if (code === "ENOENT" || code === "ENOTDIR") return;
			throw error;
		}
		if (ancestorRealPaths.has(realDirectory)) return;
		ancestorRealPaths.add(realDirectory);
		try {
			for (const entry of entries) {
				if (entry.name.startsWith(".")) continue;
				const entryPath = path.join(currentDirectory, entry.name);
				let isFile = entry.isFile();
				let isDirectory = entry.isDirectory();
				if (!isFile && !isDirectory) try {
					const stats = await stat(entryPath);
					isFile = stats.isFile();
					isDirectory = stats.isDirectory();
				} catch (error) {
					const code = error.code;
					if (code === "ENOENT" || code === "ELOOP") continue;
					throw error;
				}
				if (isFile) files.push(`${prefix}${entry.name}`);
				else if (isDirectory && recursive) await walk(entryPath, `${prefix}${entry.name}/`);
			}
		} finally {
			ancestorRealPaths.delete(realDirectory);
		}
	}
	await walk(directory, "");
	return files;
}
function matchesWatchedContext(file, context) {
	const candidate = path.relative(context.directory, file);
	if (candidate.length === 0 || candidate === ".." || candidate.startsWith("../") || candidate.split("/").some((segment) => segment.startsWith(".")) || !context.recursive && candidate.includes("/")) return false;
	if (context.recursive) return true;
	return context.pattern === "" || new RegExp(context.pattern, context.flags).test(`./${candidate}`);
}
function filterFlags(flags) {
	return flags.replace(/[gy]/g, "");
}
function stripTrailingSlash(value) {
	return value.endsWith("/") ? value.slice(0, -1) : value;
}
//#endregion
export { _mayContainRequireContextCall, createRequireContextPlugin };
