import { parseArgs } from "node:util";
//#region src/previews-deploy.ts
function validatePreviewName(name) {
	const trimmed = name.trim();
	if (!trimmed) throw new Error("Preview name must not be empty.");
	if (trimmed.includes("\0")) throw new Error("Preview names cannot contain null bytes.");
	if (trimmed.startsWith("-")) throw new Error("Preview name must not start with '-'.");
	return trimmed;
}
function validateMode(mode) {
	const trimmed = mode.trim();
	if (!trimmed) throw new Error("--mode requires a non-empty value.");
	return trimmed;
}
/** CLI options for `vinext-cloudflare previews deploy`. */
function parsePreviewsDeployArgs(args) {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		strict: true,
		options: {
			help: {
				type: "boolean",
				short: "h",
				default: false
			},
			mode: { type: "string" },
			"skip-build": {
				type: "boolean",
				default: false
			},
			"vite-config": { type: "string" }
		}
	});
	if (positionals.length > 1) throw new Error("Expected at most one Preview name: previews deploy [preview-name].");
	return {
		help: values.help,
		name: positionals[0] === void 0 ? void 0 : validatePreviewName(positionals[0]),
		mode: values.mode === void 0 ? void 0 : validateMode(values.mode),
		skipBuild: values["skip-build"],
		viteConfig: values["vite-config"]?.trim() || void 0
	};
}
//#endregion
export { parsePreviewsDeployArgs };
