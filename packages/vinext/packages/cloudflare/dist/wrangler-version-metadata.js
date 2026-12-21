//#region src/wrangler-version-metadata.ts
function assertCdnVersionMetadataConfig({ binding, configuredBinding, configPath }) {
	if (configuredBinding === binding) return;
	const location = configPath ? ` in ${configPath}` : "";
	const found = configuredBinding ? ` declares ${JSON.stringify(configuredBinding)} instead` : " does not declare version_metadata";
	throw new Error(`[vinext] Cloudflare CDN warmup requires version metadata binding ${JSON.stringify(binding)}, but the effective Wrangler config${location}${found}. Deploy the generated Wrangler config finalized by workersCacheCdnAdapter(), or add the binding to this effective config and align workersCacheCdnAdapter({ versionMetadataBinding }) when using a custom name.`);
}
//#endregion
export { assertCdnVersionMetadataConfig };
