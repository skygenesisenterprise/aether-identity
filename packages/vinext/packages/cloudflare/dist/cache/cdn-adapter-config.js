import path from "node:path";
import fs from "node:fs/promises";
//#region src/cache/cdn-adapter-config.ts
const CACHED_RESPONSE_STAGE_EXPORT = "VinextCachedResponse";
const UNCACHED_RESPONSE_STAGE_EXPORT = "VinextUncachedResponse";
const CTX_EXPORTS_DEFAULT_DATE = "2025-11-17";
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function configureCdnVersionMetadata(config, options) {
	if (!Object.hasOwn(config, "version_metadata")) return {
		...config,
		version_metadata: { binding: options.binding }
	};
	if (!isRecord(config.version_metadata)) throw new Error("[vinext] The generated Wrangler config has an invalid version_metadata value.");
	const existingBinding = config.version_metadata.binding;
	if (typeof existingBinding !== "string" || existingBinding.length === 0) throw new Error("[vinext] The generated Wrangler config has an invalid version_metadata.binding value.");
	if (existingBinding === options.binding) return config;
	if (!options.bindingIsExplicit) throw new Error(`[vinext] workersCacheCdnAdapter() uses the default version metadata binding ${JSON.stringify(options.binding)}, but the generated Wrangler config already declares ${JSON.stringify(existingBinding)}. Align the Wrangler binding or configure workersCacheCdnAdapter({ versionMetadataBinding: ${JSON.stringify(existingBinding)} }).`);
	return {
		...config,
		version_metadata: { binding: options.binding }
	};
}
/** Add the per-entrypoint Workers Cache policy to an emitted Wrangler config. */
function configureWorkersCacheEntrypoints(config) {
	const configuredExports = config.exports ?? {};
	const compatibilityFlags = config.compatibility_flags ?? [];
	if (compatibilityFlags.includes("disable_ctx_exports")) throw new Error("[vinext] workersCacheCdnAdapter() requires ctx.exports, but the generated Wrangler config explicitly disables it with disable_ctx_exports.");
	const configuredCompatibilityFlags = config.compatibility_date === void 0 || config.compatibility_date < CTX_EXPORTS_DEFAULT_DATE ? compatibilityFlags.includes("enable_ctx_exports") ? compatibilityFlags : [...compatibilityFlags, "enable_ctx_exports"] : compatibilityFlags.filter((flag) => flag !== "enable_ctx_exports");
	for (const name of [
		"default",
		CACHED_RESPONSE_STAGE_EXPORT,
		UNCACHED_RESPONSE_STAGE_EXPORT
	]) {
		const existing = configuredExports[name];
		if (existing?.type !== void 0 && existing.type !== "worker") throw new Error(`[vinext] workersCacheCdnAdapter() cannot configure the reserved Worker export ${JSON.stringify(name)} because it is already declared as ${JSON.stringify(existing.type)}.`);
	}
	return {
		...config,
		compatibility_flags: configuredCompatibilityFlags,
		exports: {
			...configuredExports,
			default: {
				...configuredExports.default,
				type: "worker",
				cache: { enabled: false }
			},
			[CACHED_RESPONSE_STAGE_EXPORT]: {
				...configuredExports[CACHED_RESPONSE_STAGE_EXPORT],
				type: "worker",
				cache: { enabled: true }
			},
			[UNCACHED_RESPONSE_STAGE_EXPORT]: {
				...configuredExports[UNCACHED_RESPONSE_STAGE_EXPORT],
				type: "worker",
				cache: { enabled: false }
			}
		}
	};
}
async function readGeneratedConfig(generatedConfigPath, allowMissing) {
	try {
		const parsed = JSON.parse(await fs.readFile(generatedConfigPath, "utf8"));
		if (!isRecord(parsed)) throw new TypeError("the root value must be an object");
		return parsed;
	} catch (cause) {
		if (allowMissing && cause !== null && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return null;
		throw new Error(`[vinext] Could not read the generated Wrangler config at ${generatedConfigPath}.`, { cause });
	}
}
async function writeGeneratedConfig(generatedConfigPath, config) {
	await fs.writeFile(generatedConfigPath, `${JSON.stringify(config, null, 2)}\n`);
}
async function usesCloudflareBuildOutput(root) {
	try {
		return (await fs.stat(path.resolve(root, "cloudflare.config.ts"))).isFile();
	} catch (cause) {
		if (cause !== null && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return false;
		throw cause;
	}
}
/** Apply the complete CDN adapter policy to the primary generated config. */
async function finalizeCdnAdapterBuildOutput({ root, outDir, isPrimaryServerOutput, binding, bindingIsExplicit }) {
	if (!isPrimaryServerOutput) return;
	const generatedConfigPath = path.resolve(outDir, "wrangler.json");
	const generatedConfig = await readGeneratedConfig(generatedConfigPath, await usesCloudflareBuildOutput(root));
	if (!generatedConfig) return;
	await writeGeneratedConfig(generatedConfigPath, configureWorkersCacheEntrypoints(configureCdnVersionMetadata(generatedConfig, {
		binding,
		bindingIsExplicit
	})));
}
//#endregion
export { configureCdnVersionMetadata, configureWorkersCacheEntrypoints, finalizeCdnAdapterBuildOutput };
