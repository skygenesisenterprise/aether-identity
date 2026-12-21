import { parseProgram } from "./ast-utils.js";
import { magicStringTransformResult } from "./transform-result.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { normalizePath } from "vite";
import MagicString from "magic-string";
//#region src/plugins/instrumentation-client.ts
function insertionPositionAfterDirectives(code) {
	const ast = parseProgram(code);
	let insertPos = 0;
	for (const node of ast.body) {
		if (node.type !== "ExpressionStatement" || node.directive === void 0) break;
		insertPos = node.end;
	}
	return insertPos;
}
function createInstrumentationServerTransformPlugin(getInstrumentationPath, getValues) {
	return {
		name: "vinext:instrumentation-server-values",
		applyToEnvironment(environment) {
			return environment.name !== "client";
		},
		transform(code, id) {
			const instrumentationPath = getInstrumentationPath();
			if (!instrumentationPath) return null;
			if (normalizePath(stripViteModuleQuery(id)) !== instrumentationPath) return null;
			const entries = Object.entries(getValues());
			if (entries.length === 0 || code.includes("__vinextInstrumentationServerValues")) return null;
			const assignments = entries.map(([key, value]) => {
				const serialized = JSON.stringify(value);
				return `globalThis[${JSON.stringify(key)}] = ${serialized ?? "undefined"};`;
			}).join("\n");
			const s = new MagicString(code);
			s.appendLeft(insertionPositionAfterDirectives(code), `\n/* __vinextInstrumentationServerValues */\n${assignments}\n`);
			return magicStringTransformResult(s, { hires: true });
		}
	};
}
function createInstrumentationClientTransformPlugin(getInstrumentationClientPath, getRouteManifest) {
	let isDev = false;
	return {
		name: "vinext:instrumentation-client",
		configResolved(config) {
			isDev = config.command === "serve";
		},
		transform(code, id) {
			const instrumentationClientPath = getInstrumentationClientPath();
			if (!instrumentationClientPath) return null;
			if (normalizePath(stripViteModuleQuery(id)) !== instrumentationClientPath) return null;
			const routeManifest = getRouteManifest();
			const shouldInjectManifest = routeManifest !== void 0 && !code.includes("globalThis[\"_sentryRouteManifest\"]");
			const shouldInjectDevTimer = isDev && !code.includes("__vinextInstrumentationClientStart");
			if (!shouldInjectManifest && !shouldInjectDevTimer) return null;
			const insertPos = insertionPositionAfterDirectives(code);
			const s = new MagicString(code);
			const preamble = [shouldInjectManifest ? `globalThis["_sentryRouteManifest"] = ${JSON.stringify(routeManifest)};` : "", shouldInjectDevTimer ? "const __vinextInstrumentationClientStart = performance.now();" : ""].filter(Boolean).join("\n");
			s.appendLeft(insertPos, `\n${preamble}\n`);
			if (shouldInjectDevTimer) s.append("\nconst __vinextInstrumentationClientEnd = performance.now();\nconst __vinextInstrumentationClientDuration = __vinextInstrumentationClientEnd - __vinextInstrumentationClientStart;\n// Match Next.js: only report slow client instrumentation during dev.\n// Production should execute the hook without additional timing overhead.\nif (__vinextInstrumentationClientDuration > 16) {\n  console.log(`[Client Instrumentation Hook] Slow execution detected: ${__vinextInstrumentationClientDuration.toFixed(0)}ms (Note: Code download overhead is not included in this measurement)`);\n}\n");
			return magicStringTransformResult(s, { hires: true });
		}
	};
}
//#endregion
export { createInstrumentationClientTransformPlugin, createInstrumentationServerTransformPlugin };
