import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { escapeRegExp } from "../utils/regex.js";
import { parseProgramAsync } from "./ast-utils.js";
import { serverReferenceProxyResult } from "./transform-result.js";
import { USE_CACHE_PLUGIN_NAME as PLUGIN_NAME } from "./use-cache-callable.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { isCSSRequest, transformWithOxc } from "vite";
//#region src/plugins/worker-use-server.ts
const WORKER_REFERENCE_RUNTIME_ID = "\0vinext:worker-server-reference";
const WORKER_REFERENCE_RUNTIME_ID_RE = /^\0vinext:worker-server-reference$/;
function workerReferenceRuntime(browserRuntime) {
	return `import { createServerReference } from ${JSON.stringify(browserRuntime)};

function callServer() {
  return new Promise(() => {
    reportError(new Error("Server Functions cannot be called from a browser Web Worker."));
  });
}

export function createWorkerServerReference(id, name) {
  return createServerReference(id, callServer, undefined, undefined, name);
}
`;
}
/** A module-local binding that cannot collide with any name in `code`. */
function uniqueBinding(code, base) {
	let binding = base;
	while (code.includes(binding)) binding += "_";
	return binding;
}
function isPlainFilePath(id) {
	return !/[\0?#]/.test(id) && fs.existsSync(id);
}
function withPositionedError(ctx, run) {
	return Promise.resolve().then(run).catch((error) => {
		if (error instanceof Error && "pos" in error && typeof error.pos === "number") ctx.error(error.message, error.pos);
		throw error;
	});
}
/**
* Replace `"use server"` modules in browser Web Worker bundles with Server
* Function reference proxies.
*
* Vite bundles every worker in a fresh plugin container built from
* `worker.plugins`, so @vitejs/plugin-rsc's `rsc:use-server` transform never
* sees worker modules in production builds and the module bodies would be
* emitted verbatim. Next.js compiles workers as part of the browser graph,
* where `"use server"` exports become `createServerReference(...)` proxies.
* This mirrors the client-environment branch of `rsc:use-server` with the
* same reference keys, without claiming references.
*
* The worker realm has no router to dispatch Server Function calls. Next.js's
* `callServer` dispatches inside `startTransition`, so the dispatch error is
* reported globally and the call's promise never settles; the worker
* references reproduce that instead of reaching the server.
*/
async function createWorkerUseServerPlugins(options) {
	const rscRequire = createRequire(options.rscPluginPath);
	const importRscModule = (specifier) => import(pathToFileURL(rscRequire.resolve(specifier)).href);
	const browserRuntime = pathToFileURL(rscRequire.resolve("@vitejs/plugin-rsc/react/browser")).href;
	const [transforms, rscCore] = await Promise.all([importRscModule("@vitejs/plugin-rsc/transforms"), importRscModule("@vitejs/plugin-rsc/core/plugin")]);
	let manager;
	let useCacheApi;
	const useServerPlugin = {
		name: "vinext:worker-use-server",
		async configResolved(config) {
			// @vitejs/plugin-rsc's plugin API (and its reference manager) lives.
			const mainConfig = config.mainConfig;
			manager = (await options.rscPluginModule).getPluginApi(mainConfig ?? config)?.manager;
			useCacheApi = (mainConfig ?? config).plugins.find((plugin) => plugin.name === PLUGIN_NAME)?.api;
		},
		resolveId: {
			filter: { id: WORKER_REFERENCE_RUNTIME_ID_RE },
			handler: (source) => source
		},
		load: {
			filter: { id: WORKER_REFERENCE_RUNTIME_ID_RE },
			handler: () => workerReferenceRuntime(browserRuntime)
		},
		transform: {
			filter: { code: "use server" },
			async handler(code, id) {
				let ast = await parseProgramAsync(code);
				if (!transforms.hasDirective(ast.body, "use server")) return null;
				if (!manager) throw new Error("vinext: cannot compile a \"use server\" module in a Web Worker without @vitejs/plugin-rsc.");
				const expanded = await withPositionedError(this, () => transforms.transformExpandExportAll({
					code,
					ast,
					importer: id,
					resolve: async (source, importer) => (await this.resolve(source, importer))?.id,
					load: async (target) => {
						if (!isPlainFilePath(target)) throw new Error(`vinext: a "use server" module imported by a Web Worker cannot \`export *\` from ${JSON.stringify(target)}; re-export its names explicitly.`);
						this.addWatchFile(target);
						const source = await fs.promises.readFile(target, "utf-8");
						return parseProgramAsync((await transformWithOxc(source, target, { sourcemap: false })).code);
					}
				}));
				if (expanded) {
					code = expanded.code;
					ast = await parseProgramAsync(code);
				}
				const { referenceKey } = manager.serverReferences.resolve(id, "rsc");
				const runtime = uniqueBinding(code, "$$vinextWorkerReference");
				const result = await withPositionedError(this, () => transforms.transformDirectiveProxyExport(ast, {
					code,
					directive: "use server",
					rejectNonAsyncFunction: true,
					runtime: (name) => `${runtime}(${JSON.stringify(`${referenceKey}#${name}`)}, ${JSON.stringify(name)})`
				}));
				if (!result?.output.hasChanged()) return null;
				result.output.prepend(`import { createWorkerServerReference as ${runtime} } from ${JSON.stringify(WORKER_REFERENCE_RUNTIME_ID)};\n`);
				return serverReferenceProxyResult(this.environment, result.output);
			}
		}
	};
	const useCachePlugin = {
		name: "vinext:worker-use-cache",
		transform: {
			filter: { code: "use cache" },
			async handler(code, id) {
				if (isCSSRequest(id)) return null;
				const api = useCacheApi;
				if (!api) throw new Error("vinext: cannot compile a \"use cache\" module in a Web Worker without vinext's \"use cache\" plugin.");
				const runtime = uniqueBinding(code, "$$vinextWorkerReference");
				const output = await withPositionedError(this, () => api.transformWorkerModule(code, id, (referenceId, name) => `${runtime}(${JSON.stringify(referenceId)}, ${JSON.stringify(name)})`));
				if (!output) return null;
				output.prepend(`import { createWorkerServerReference as ${runtime} } from ${JSON.stringify(WORKER_REFERENCE_RUNTIME_ID)};\n`);
				return serverReferenceProxyResult(this.environment, output);
			}
		}
	};
	const patchHook = rscCore.default().find((plugin) => plugin.name === "rsc:patch-react-server-dom-webpack")?.transform;
	if (!patchHook || typeof patchHook !== "object") throw new Error("vinext: @vitejs/plugin-rsc no longer exposes its Flight client patch plugin.");
	const flightClientDir = path.dirname(rscRequire.resolve("@vitejs/plugin-rsc/vendor/react-server-dom/client.browser"));
	return [
		{
			name: "vinext:worker-patch-react-server-dom",
			transform: {
				filter: {
					id: new RegExp(`^${escapeRegExp(`${toSlash(flightClientDir)}/`)}`),
					code: "__webpack_require__"
				},
				handler: patchHook.handler
			}
		},
		useCachePlugin,
		useServerPlugin
	];
}
//#endregion
export { createWorkerUseServerPlugins };
