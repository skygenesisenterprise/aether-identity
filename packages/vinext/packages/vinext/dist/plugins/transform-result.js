//#region src/plugins/transform-result.ts
/** Build the standard code + sourcemap result returned by source transforms. */
function magicStringTransformResult(output, options = { hires: "boundary" }) {
	let source = output;
	let map;
	return {
		code: output.toString(),
		get map() {
			if (source) {
				map = source.generateMap(options);
				source = void 0;
			}
			return map;
		}
	};
}
/**
* Build the result of a transform that replaces a module with Server Function
* reference proxies. Like @vitejs/plugin-rsc's `rsc:use-server`, builds return
* an empty map so the replaced module's source doesn't ship in sourcemaps.
* Rolldown < 1.2.18 (Vite < 8.3.7) refills empty maps with the module's
* original code, so this needs Rolldown >= 1.2.18 to take effect.
*/
function serverReferenceProxyResult(environment, output, options) {
	if (environment.mode === "build") return {
		code: output.toString(),
		map: { mappings: "" }
	};
	return magicStringTransformResult(output, options);
}
/**
* Drop the sourcemap from a transform result when the build environment
* discards it, mirroring Vite's own transforms
* (`config.build.sourcemap ? s.generateMap(...) : null`). Dev and builds with
* sourcemaps enabled keep the result unchanged.
*/
function omitUnusedBuildSourcemap(environment, result) {
	if (!result || environment?.mode !== "build" || environment.config?.build?.sourcemap !== false) return result;
	return {
		code: result.code,
		map: null
	};
}
//#endregion
export { magicStringTransformResult, omitUnusedBuildSourcemap, serverReferenceProxyResult };
