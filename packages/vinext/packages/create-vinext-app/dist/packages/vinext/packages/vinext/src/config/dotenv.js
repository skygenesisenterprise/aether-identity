import path from "../../../../../../node_modules/.pnpm/pathslash@0.1.0/node_modules/pathslash/dist/index.js";
import fs from "node:fs";
//#region ../vinext/src/config/dotenv.ts
const DOTENV_LINE = /^\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?$/gm;
function parseDotenv(content) {
	const parsed = {};
	const lines = content.replace(/\r\n?/g, "\n");
	for (const match of lines.matchAll(DOTENV_LINE)) {
		let value = (match[2] ?? "").trim();
		const quote = value[0];
		value = value.replace(/^(['"`])([\s\S]*)\1$/gm, "$2");
		if (quote === "\"") value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
		parsed[match[1]] = value;
	}
	return parsed;
}
/**
* Next.js-compatible dotenv lookup order (highest priority first).
*/
function getDotenvFiles(mode) {
	return [
		`.env.${mode}.local`,
		...mode === "test" ? [] : [".env.local"],
		`.env.${mode}`,
		".env"
	];
}
/**
* Load .env files into processEnv with Next.js-like precedence:
* process.env > .env.<mode>.local > .env.local > .env.<mode> > .env.
*
* This mutates processEnv (defaults to process.env).
*
* ## Interaction with Vite's own .env loading
*
* Vite also loads .env files internally during createServer()/build(). That's
* fine — the two systems serve different purposes and don't conflict:
*
* - **vinext** populates `process.env` so that server-side code (SSR, API
*   routes, Server Components) can read env vars at runtime, and so the Vite
*   plugin's `config()` hook can scan `process.env` for `NEXT_PUBLIC_*` vars
*   to inline via `define`.
*
* - **Vite** loads .env files to populate `import.meta.env.VITE_*` for its
*   own client exposure mechanism (which Next.js apps don't use).
*
* Because we load first and neither system overwrites existing keys, Vite's
* pass is effectively a no-op for overlapping keys. For `start` and `deploy`
* commands (which don't go through Vite at all), this is the only loading.
*/
function loadDotenv({ root, mode, processEnv = process.env }) {
	const loadedFiles = [];
	const loadedEnv = {};
	for (const relativeFile of getDotenvFiles(mode)) {
		const filePath = path.join(root, relativeFile);
		if (!fs.existsSync(filePath)) continue;
		const expanded = expandEnv(parseDotenv(fs.readFileSync(filePath, "utf-8")), processEnv);
		for (const [key, value] of Object.entries(expanded)) {
			if (processEnv[key] !== void 0) continue;
			processEnv[key] = value;
			loadedEnv[key] = value;
		}
		loadedFiles.push(relativeFile);
	}
	return {
		mode,
		loadedFiles,
		loadedEnv
	};
}
function expandEnv(parsed, processEnv) {
	const expanded = { ...parsed };
	for (const key of Object.keys(expanded)) {
		const processValue = processEnv[key];
		expanded[key] = (processValue && processValue !== expanded[key] ? processValue : expandValue(expanded[key], processEnv, expanded)).replace(/\\\$/g, "$");
	}
	return expanded;
}
function expandValue(value, processEnv, parsed) {
	const env = {
		...parsed,
		...processEnv
	};
	const envRefRe = /(?<!\\)\${([^{}]+)}|(?<!\\)\$([A-Za-z_][A-Za-z0-9_]*)/g;
	const seen = /* @__PURE__ */ new Set();
	let result = value;
	let match;
	while ((match = envRefRe.exec(result)) !== null) {
		seen.add(result);
		const [template, braced, bare] = match;
		const expression = braced || bare;
		const operator = expression.match(/(:\+|\+|:-|-)/)?.[0];
		const parts = operator ? expression.split(operator) : [expression];
		const refKey = parts.shift();
		const operand = parts.join(operator ?? "");
		const refValue = env[refKey];
		let replacement;
		if (operator === ":+" || operator === "+") replacement = refValue ? operand : "";
		else if (refValue) replacement = seen.has(refValue) ? operand : refValue;
		else replacement = operand;
		result = result.replace(template, replacement);
		if (result === parsed[refKey]) break;
		envRefRe.lastIndex = 0;
	}
	return result;
}
//#endregion
export { getDotenvFiles, loadDotenv };
