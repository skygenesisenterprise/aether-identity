import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { escapeRegExp, exactRegExpLiteral } from "../utils/regex.js";
import { DYNAMIC_IMPORT_PRESCAN, SCRIPT_MODULE_ID_RE, parseProgram, scriptParserLanguage, walkAst } from "./ast-utils.js";
import { isUnknownRecord } from "../utils/record.js";
import { magicStringTransformResult } from "./transform-result.js";
import { NODE_MODULES_PATH_RE } from "../utils/path.js";
import { createTransformCache } from "./transform-cache.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import MagicString from "magic-string";
//#region src/plugins/extensionless-dynamic-import.ts
const MODULE_EXTENSIONS = [
	".mjs",
	".js",
	".mts",
	".ts",
	".jsx",
	".tsx",
	".json"
];
function createExtensionlessDynamicImportPlugin() {
	let transformConfig = {
		aliases: [],
		moduleExtensions: MODULE_EXTENSIONS,
		exportConditions: /* @__PURE__ */ new Set([
			"import",
			"module",
			"node",
			"development",
			"default"
		])
	};
	const environmentConfigs = /* @__PURE__ */ new WeakMap();
	const cached = createTransformCache();
	return {
		name: "vinext:extensionless-dynamic-import",
		enforce: "pre",
		configResolved(config) {
			transformConfig = createTransformConfig(config);
		},
		transform: {
			filter: {
				id: {
					include: SCRIPT_MODULE_ID_RE,
					exclude: NODE_MODULES_PATH_RE
				},
				code: DYNAMIC_IMPORT_PRESCAN
			},
			handler(code, id) {
				const environmentConfig = this.environment?.config;
				let activeConfig = transformConfig;
				if (environmentConfig) {
					activeConfig = environmentConfigs.get(environmentConfig) ?? createTransformConfig(environmentConfig);
					environmentConfigs.set(environmentConfig, activeConfig);
				}
				return cached(id, code, activeConfig, () => transformExtensionlessImports(code, id, activeConfig));
			}
		}
	};
}
function transformExtensionlessImports(code, id, config) {
	const lang = scriptParserLanguage(id);
	let ast;
	try {
		ast = parseProgram(code, { lang });
	} catch {
		return null;
	}
	const imports = collectExtensionlessImports(ast, code, config, id);
	if (imports.length === 0) return null;
	const output = new MagicString(code);
	for (const dynamicImport of imports) {
		const source = code.slice(dynamicImport.sourceStart, dynamicImport.sourceEnd);
		output.overwrite(dynamicImport.start, dynamicImport.end, dynamicImport.kind === "package" ? buildPackageReplacement(source, dynamicImport.resolution) : buildReplacement(source, dynamicImport.globPattern, dynamicImport.moduleExtensions));
	}
	return magicStringTransformResult(output);
}
function collectExtensionlessImports(ast, code, config, id) {
	const imports = [];
	walkAst(ast, (node) => {
		const parsed = parseExtensionlessImport(node, code, config, id);
		if (parsed) {
			imports.push(parsed);
			return false;
		}
	});
	return imports;
}
function parseExtensionlessImport(node, code, config, id) {
	if (node.type !== "ImportExpression") return null;
	if (node.options != null) return null;
	const source = node.source;
	if (source.type !== "TemplateLiteral" || source.expressions.length === 0) return null;
	const quasiTexts = source.quasis.map(templateElementText);
	if (quasiTexts.some((text) => text == null)) return null;
	const texts = quasiTexts;
	const first = texts[0];
	if (!isImportPrefix(code.slice(node.start, source.start))) return null;
	if (texts.some((text) => /[*?[\]{}()!?#]/.test(text))) return null;
	if (!(first.startsWith("./") || first.startsWith("../"))) {
		const resolution = resolvePackageImport(first, texts, id, config.exportConditions, config.aliases);
		return resolution ? {
			kind: "package",
			start: node.start,
			end: node.end,
			sourceStart: source.start,
			sourceEnd: source.end,
			resolution
		} : null;
	}
	if (texts.slice(1).some((text) => text.includes("."))) return null;
	const directoryEnd = first.lastIndexOf("/") + 1;
	const directory = first.slice(0, directoryEnd);
	const filenamePrefix = first.slice(directoryEnd);
	if (filenamePrefix.includes(".")) return null;
	return {
		kind: "relative",
		start: node.start,
		end: node.end,
		sourceStart: source.start,
		sourceEnd: source.end,
		globPattern: filenamePrefix.length > 0 ? [`${first}*`, `${first}*/**/*`] : `${directory}**/*`,
		moduleExtensions: config.moduleExtensions
	};
}
function resolvePackageImport(first, texts, id, exportConditions, aliases) {
	const packageName = parsePackageName(first);
	if (packageName === null || first === packageName || !first.startsWith(`${packageName}/`)) return null;
	if (aliasesMayMatch(aliases, [first, ...texts.slice(1)].join("*"))) return null;
	const packageInfo = resolvePackageInfo(packageName, id);
	if (packageInfo === null || !isUnknownRecord(packageInfo.packageJson.exports)) return null;
	const requestPattern = `./${[first.slice(packageName.length + 1), ...texts.slice(1)].join("*")}`;
	const matchedExport = findBestPackageExport(packageInfo.packageJson.exports, requestPattern);
	if (matchedExport === null) return null;
	const { keyMatch, exportValue } = matchedExport;
	for (const target of resolveExportTargets(exportValue, exportConditions)) {
		if (!target.startsWith("./")) continue;
		const targetParts = decodePackageTarget(target);
		if (targetParts === null) continue;
		const [targetPrefix, targetSuffix] = targetParts;
		const decodedCapture = decodeRequestCapturePattern(keyMatch.capture);
		if (decodedCapture === null) continue;
		const absoluteGlob = path.resolve(packageInfo.packageRoot, `${targetPrefix.slice(2)}${decodedCapture}${targetSuffix}`);
		const absolutePrefix = path.resolve(packageInfo.packageRoot, targetPrefix.slice(2));
		if (!isWithinPackage(packageInfo.packageRoot, absoluteGlob) || !isWithinPackage(packageInfo.packageRoot, absolutePrefix)) continue;
		const importerDirectory = resolveImporterDirectory(id);
		const globPath = toImporterPath(importerDirectory, absoluteGlob);
		const resolvedPrefixPath = toImporterPath(importerDirectory, absolutePrefix);
		if (globPath === null || resolvedPrefixPath === null) return null;
		const resolvedPrefix = resolvedPrefixPath.replace(/\/+$/, "") + (targetPrefix.endsWith("/") ? "/" : "");
		const globPattern = buildPackageGlobPatterns(resolvedPrefix, decodedCapture, targetSuffix);
		if (globPattern === null) return null;
		return {
			globPattern,
			packageName,
			requestPrefix: `${packageName}/${keyMatch.prefix.slice(2)}`,
			requestSuffix: keyMatch.suffix,
			resolvedPrefix,
			resolvedSuffix: targetSuffix
		};
	}
	return null;
}
function findBestPackageExport(exports, requestPattern) {
	let best = null;
	for (const [exportKey, exportValue] of Object.entries(exports)) {
		const keyMatch = matchWildcardPattern(exportKey, requestPattern);
		if (keyMatch === null) continue;
		if (best === null || comparePatternKeys(exportKey, best.exportKey) < 0) best = {
			exportKey,
			keyMatch,
			exportValue
		};
	}
	if (best === null || hasHigherPrecedenceExportIntersection(exports, requestPattern, best.exportKey)) return null;
	return {
		keyMatch: best.keyMatch,
		exportValue: best.exportValue
	};
}
function hasHigherPrecedenceExportIntersection(exports, requestPattern, selectedKey) {
	for (const exportKey of Object.keys(exports)) {
		if (exportKey === selectedKey || exportKey === ".") continue;
		if (!exportKey.includes("*")) {
			if (matchesTemplatePattern(requestPattern, exportKey)) return true;
			continue;
		}
		if (comparePatternKeys(exportKey, selectedKey) < 0 && wildcardPatternsMayIntersect(requestPattern, exportKey)) return true;
	}
	return false;
}
function matchesTemplatePattern(templatePattern, value) {
	const source = templatePattern.split("*").map(escapeRegExp).join(".*");
	return new RegExp(`^${source}$`).test(value);
}
function wildcardPatternsMayIntersect(left, right) {
	const leftBounds = wildcardPatternBounds(left);
	const rightBounds = wildcardPatternBounds(right);
	return (leftBounds.prefix.startsWith(rightBounds.prefix) || rightBounds.prefix.startsWith(leftBounds.prefix)) && (leftBounds.suffix.endsWith(rightBounds.suffix) || rightBounds.suffix.endsWith(leftBounds.suffix));
}
function wildcardPatternBounds(pattern) {
	const firstWildcard = pattern.indexOf("*");
	const lastWildcard = pattern.lastIndexOf("*");
	return {
		prefix: pattern.slice(0, firstWildcard),
		suffix: pattern.slice(lastWildcard + 1)
	};
}
function comparePatternKeys(left, right) {
	const leftBaseLength = left.indexOf("*") + 1;
	return right.indexOf("*") + 1 - leftBaseLength || right.length - left.length;
}
function parsePackageName(specifierPrefix) {
	const segments = specifierPrefix.split("/");
	if (specifierPrefix.startsWith("@")) return segments.length >= 2 && segments[0] && segments[1] ? `${segments[0]}/${segments[1]}` : null;
	return segments[0] || null;
}
function aliasesMayMatch(aliases, requestPattern) {
	const requestPrefix = requestPattern.slice(0, requestPattern.indexOf("*"));
	return aliases.some((alias) => {
		const { find } = alias;
		if (find instanceof RegExp) {
			const literal = exactRegExpLiteral(find);
			if (literal !== null) return matchesTemplatePattern(requestPattern, literal);
			return !isViteInternalAlias(alias);
		}
		if (matchesTemplatePattern(requestPattern, find)) return true;
		const aliasPrefix = `${find}/`;
		return requestPrefix.startsWith(aliasPrefix) || aliasPrefix.startsWith(requestPrefix);
	});
}
function isViteInternalAlias(alias) {
	if (!(alias.find instanceof RegExp)) return false;
	const replacement = toSlash(alias.replacement);
	const source = replacement.endsWith("/vite/client/env.mjs") || replacement.endsWith("/vite/dist/client/env.mjs") ? "@vite/env" : replacement.endsWith("/vite/client/client.mjs") || replacement.endsWith("/vite/dist/client/client.mjs") ? "@vite/client" : null;
	if (source === null) return false;
	alias.find.lastIndex = 0;
	const matches = alias.find.test(source);
	alias.find.lastIndex = 0;
	return matches;
}
function decodePackageTarget(target) {
	if (target.includes("?") || target.includes("#")) return null;
	const targetParts = splitSingleWildcard(target);
	if (targetParts === null) return null;
	const [rawPrefix, rawSuffix] = targetParts;
	if (/%[\da-f]?$/i.test(rawPrefix) || /^[\da-f]/i.test(rawSuffix)) return null;
	for (const segment of target.slice(2).split("/")) {
		let decodedSegment;
		try {
			decodedSegment = decodeURIComponent(segment);
		} catch {
			return null;
		}
		if (decodedSegment === "." || decodedSegment === ".." || decodedSegment.toLowerCase() === "node_modules" || decodedSegment.includes("/") || decodedSegment.includes("\\")) return null;
	}
	const wildcard = target.indexOf("*");
	try {
		return [decodeURIComponent(target.slice(0, wildcard)), decodeURIComponent(target.slice(wildcard + 1))];
	} catch {
		return null;
	}
}
function decodeRequestCapturePattern(pattern) {
	const parts = pattern.split("*");
	for (let index = 0; index < parts.length - 1; index++) if (/%[\da-f]?$/i.test(parts[index]) || /^[\da-f]/i.test(parts[index + 1])) return null;
	const decodedParts = [];
	for (const part of parts) {
		const decodedSegments = [];
		for (const segment of part.split("/")) {
			let decodedSegment;
			try {
				decodedSegment = decodeURIComponent(segment);
			} catch {
				return null;
			}
			if (decodedSegment.includes("/") || decodedSegment.includes("\\")) return null;
			decodedSegments.push(decodedSegment);
		}
		decodedParts.push(decodedSegments.join("/"));
	}
	return decodedParts.join("*");
}
function resolvePackageInfo(packageName, id) {
	const cleanId = id.split(/[?#]/, 1)[0];
	const selfPackage = findNearestPackageInfo(path.dirname(cleanId), packageName);
	if (selfPackage !== null) return selfPackage;
	let resolver;
	try {
		resolver = createRequire(cleanId);
	} catch {
		return null;
	}
	try {
		const entry = resolver.resolve(packageName);
		const fromEntry = findPackageInfo(path.dirname(entry), packageName);
		if (fromEntry !== null) return fromEntry;
	} catch {}
	for (const lookupPath of resolver.resolve.paths(packageName) ?? []) {
		const candidate = path.join(lookupPath, packageName, "package.json");
		const packageJson = readPackageJson(candidate);
		if (packageJson?.name === packageName) return {
			packageRoot: path.dirname(candidate),
			packageJson
		};
	}
	return null;
}
function findNearestPackageInfo(startDirectory, packageName) {
	let directory = startDirectory;
	while (true) {
		const filename = path.join(directory, "package.json");
		if (fs.existsSync(filename)) {
			const packageJson = readPackageJson(filename);
			return packageJson?.name === packageName ? {
				packageRoot: directory,
				packageJson
			} : null;
		}
		const parent = path.dirname(directory);
		if (parent === directory) return null;
		directory = parent;
	}
}
function findPackageInfo(startDirectory, packageName) {
	let directory = startDirectory;
	while (true) {
		const packageJson = readPackageJson(path.join(directory, "package.json"));
		if (packageJson?.name === packageName) return {
			packageRoot: directory,
			packageJson
		};
		const parent = path.dirname(directory);
		if (parent === directory) return null;
		directory = parent;
	}
}
function readPackageJson(filename) {
	try {
		return JSON.parse(fs.readFileSync(filename, "utf8"));
	} catch {
		return null;
	}
}
function resolveExportTargets(value, conditions) {
	if (typeof value === "string") return [value];
	if (Array.isArray(value)) return value.length === 0 ? [] : resolveExportTargets(value[0], conditions);
	if (!isUnknownRecord(value)) return [];
	for (const [condition, target] of Object.entries(value)) if (condition === "default" || conditions.has(condition)) return resolveExportTargets(target, conditions);
	return [];
}
function matchWildcardPattern(pattern, value) {
	const parts = splitSingleWildcard(pattern);
	if (parts === null) return null;
	const [prefix, suffix] = parts;
	if (!value.startsWith(prefix) || !value.endsWith(suffix)) return null;
	return {
		prefix,
		suffix,
		capture: value.slice(prefix.length, suffix.length === 0 ? void 0 : -suffix.length)
	};
}
function splitSingleWildcard(value) {
	const wildcard = value.indexOf("*");
	if (wildcard < 0 || wildcard !== value.lastIndexOf("*")) return null;
	return [value.slice(0, wildcard), value.slice(wildcard + 1)];
}
function isWithinPackage(packageRoot, target) {
	const relative = path.relative(packageRoot, target);
	return relative !== ".." && !relative.startsWith("../") && !path.isAbsolute(relative);
}
function toImporterPath(importerDirectory, absolutePath) {
	const relative = path.relative(importerDirectory, absolutePath);
	if (path.isAbsolute(relative)) return null;
	return relative.startsWith(".") ? relative : `./${relative}`;
}
const POSIX_UNESCAPED_GLOB_SYMBOLS = /(?<!\\)([()[\]{}*?|]|^!|[!+@](?=\()|\\(?![()[\]{}!*+?@|]))/g;
const WIN32_UNESCAPED_GLOB_SYMBOLS = /(?<!\\)([()[\]{}]|^!|[!+@](?=\())/g;
function escapeGlobLiteral(value) {
	const pattern = process.platform === "win32" ? WIN32_UNESCAPED_GLOB_SYMBOLS : POSIX_UNESCAPED_GLOB_SYMBOLS;
	return value.replace(pattern, "\\$&");
}
function buildPackageGlobPatterns(resolvedPrefix, capturePattern, resolvedSuffix) {
	const parts = capturePattern.split("*");
	const wildcardCount = parts.length - 1;
	if (wildcardCount === 0 || wildcardCount > 4) return null;
	let captures = [escapeGlobLiteral(parts[0])];
	for (let index = 0; index < wildcardCount; index++) {
		const suffix = escapeGlobLiteral(parts[index + 1]);
		captures = captures.flatMap((capture) => [`${capture}*${suffix}`, `${capture}*/**/*${suffix}`]);
	}
	const prefix = escapeGlobLiteral(resolvedPrefix);
	const suffix = escapeGlobLiteral(resolvedSuffix);
	const patterns = [...new Set(captures.map((capture) => `${prefix}${capture}${suffix}`)), `!${prefix}**/node_modules/**`];
	return patterns.length === 1 ? patterns[0] : patterns;
}
function resolveImporterDirectory(id) {
	const directory = path.dirname(id.split(/[?#]/, 1)[0]);
	try {
		return toSlash(fs.realpathSync.native(directory));
	} catch {
		return directory;
	}
}
function isImportPrefix(value) {
	const prefix = value.match(/^import\s*\(/)?.[0];
	if (!prefix) return false;
	let index = prefix.length;
	while (index < value.length) {
		const char = value[index];
		if (/\s/.test(char)) {
			index += 1;
			continue;
		}
		if (value.startsWith("/*", index)) {
			const commentEnd = value.indexOf("*/", index + 2);
			if (commentEnd < 0) return false;
			index = commentEnd + 2;
			continue;
		}
		if (value.startsWith("//", index)) {
			const lineEnd = value.indexOf("\n", index + 2);
			if (lineEnd < 0) return true;
			index = lineEnd + 1;
			continue;
		}
		return false;
	}
	return true;
}
function templateElementText(value) {
	const { cooked } = value.value;
	return typeof cooked === "string" ? cooked : null;
}
function getModuleExtensions(config) {
	return config.resolve.extensions.filter((extension) => extension !== ".node");
}
function getExportConditions(config) {
	const productionCondition = config.isProduction ? "production" : "development";
	const conditions = /* @__PURE__ */ new Set([
		"import",
		"default",
		productionCondition
	]);
	for (const condition of config.resolve.conditions ?? []) conditions.add(condition === "development|production" ? productionCondition : condition);
	return conditions;
}
function createTransformConfig(config) {
	return {
		aliases: config.resolve.alias ?? [],
		moduleExtensions: getModuleExtensions(config),
		exportConditions: getExportConditions(config)
	};
}
const JAVASCRIPT_STRING_ESCAPE_MAP = {
	"<": "\\u003C",
	">": "\\u003E",
	"\u2028": "\\u2028",
	"\u2029": "\\u2029"
};
function serializeJavaScriptValue(value) {
	return JSON.stringify(value).replace(/[<>\u2028\u2029]/g, (character) => JAVASCRIPT_STRING_ESCAPE_MAP[character]);
}
function buildReplacement(source, globPattern, moduleExtensions) {
	const extensions = serializeJavaScriptValue(moduleExtensions);
	return `((__vinextPath, __vinextModules = import.meta.glob(${serializeJavaScriptValue(globPattern)}), __vinextExtensions = ${extensions}) => { const __vinextLoader = __vinextModules[__vinextPath] ?? __vinextExtensions.map((__vinextExtension) => __vinextModules[__vinextPath + __vinextExtension]).find(Boolean) ?? __vinextExtensions.map((__vinextExtension) => __vinextModules[__vinextPath + "/index" + __vinextExtension]).find(Boolean); return __vinextLoader ? __vinextLoader() : Promise.reject(new Error("Cannot find module '" + __vinextPath + "'")); })(${source})`;
}
function buildPackageReplacement(source, resolution) {
	const captureEnd = resolution.requestSuffix ? `-${serializeJavaScriptValue(resolution.requestSuffix)}.length` : "undefined";
	const packageSubpathStart = resolution.packageName.length + 1;
	return `((__vinextPath, __vinextModules = import.meta.glob(${serializeJavaScriptValue(resolution.globPattern)}, { exhaustive: true })) => { const __vinextSegments = __vinextPath.slice(${packageSubpathStart}).split("/"); let __vinextDecodedSegments, __vinextCapture; try { __vinextDecodedSegments = __vinextSegments.map((__vinextSegment) => decodeURIComponent(__vinextSegment)); __vinextCapture = __vinextPath.slice(${serializeJavaScriptValue(resolution.requestPrefix)}.length, ${captureEnd}).split("/").map((__vinextSegment) => decodeURIComponent(__vinextSegment)).join("/"); } catch { return Promise.reject(new Error("Cannot find module '" + __vinextPath + "'")); } const __vinextInvalidSubpath = __vinextPath.includes("?") || __vinextPath.includes("#") || __vinextDecodedSegments.some((__vinextSegment) => __vinextSegment === "." || __vinextSegment === ".." || __vinextSegment.toLowerCase() === "node_modules" || __vinextSegment.includes("/") || __vinextSegment.includes("\\\\")); if (__vinextInvalidSubpath) return Promise.reject(new Error("Cannot find module '" + __vinextPath + "'")); const __vinextResolvedPath = (${serializeJavaScriptValue(resolution.resolvedPrefix)} + __vinextCapture + ${serializeJavaScriptValue(resolution.resolvedSuffix)}).replace(/\\/+/g, "/"); const __vinextLoader = __vinextModules[__vinextResolvedPath]; return __vinextLoader ? __vinextLoader() : Promise.reject(new Error("Cannot find module '" + __vinextPath + "'")); })(${source})`;
}
//#endregion
export { createExtensionlessDynamicImportPlugin };
