import { parseWorkersDevUrl } from "./workers-dev-url.js";
import { parseCdnWarmupDeploymentUrl } from "./worker-deployment-url.js";
import { buildNodeCliInvocation, resolveCfBin, resolveWranglerBin, validateWranglerEnvName } from "./deploy.js";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
//#region src/version-deploy.ts
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readBuildOutputWorkerName(root) {
	const configPath = path.join(root, ".cloudflare", "output", "v0", "workers", "default", "worker.config.json");
	let config;
	try {
		config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	} catch (cause) {
		throw new Error("Could not read the generated Cloudflare Build Output config. Rebuild the app before deploying.", { cause });
	}
	const name = isRecord(config) ? config.name : void 0;
	if (typeof name !== "string" || name.length === 0) throw new Error("The generated Cloudflare Build Output config does not declare a Worker name.");
	return name;
}
function parseJsonObject(output) {
	const trimmed = output.trim();
	if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
	try {
		const parsed = JSON.parse(trimmed);
		return isRecord(parsed) || Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
function findStringInRecord(value, keys) {
	if (!isRecord(value)) return null;
	for (const key of keys) {
		const field = value[key];
		if (typeof field === "string" && field.length > 0) return field;
	}
	return null;
}
function findVersionIdInUploadJson(parsed) {
	if (!isRecord(parsed)) return null;
	return findStringInRecord(parsed, [
		"version_id",
		"versionId",
		"id"
	]) ?? findStringInRecord(parsed.version, [
		"version_id",
		"versionId",
		"id"
	]) ?? findStringInRecord(parsed.result, [
		"version_id",
		"versionId",
		"id"
	]);
}
function findPreviewUrlInUploadJson(parsed) {
	if (!isRecord(parsed)) return null;
	return findStringInRecord(parsed, [
		"preview_url",
		"previewUrl",
		"url"
	]) ?? findStringInRecord(parsed.version, [
		"preview_url",
		"previewUrl",
		"url"
	]) ?? findStringInRecord(parsed.result, [
		"preview_url",
		"previewUrl",
		"url"
	]);
}
function parseVersionId(output) {
	const versionIdPattern = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
	const labeledVersionId = output.match(new RegExp(`Worker\\s+Version\\s+ID\\s*:\\s*(${versionIdPattern})\\b`, "i"))?.[1];
	if (labeledVersionId) return labeledVersionId;
	return output.match(new RegExp(`\\b${versionIdPattern}\\b`))?.[0] ?? null;
}
function parseUploadedWorkerName(output) {
	return stripVTControlCharacters(output).match(/^\s*(?:[│|]\s*)?Uploaded\s+(\S+)\s+\(\d+(?:\.\d+)?\s+sec\)\s*$/im)?.[1] ?? null;
}
function parseWranglerVersionUploadOutput(output) {
	const parsed = parseJsonObject(output);
	const versionId = findVersionIdInUploadJson(parsed) ?? parseVersionId(output);
	const previewUrl = findPreviewUrlInUploadJson(parsed) ?? parseWorkersDevUrl(output);
	const workerName = parseUploadedWorkerName(output);
	if (!versionId) throw new Error("Could not detect Worker version ID from `wrangler versions upload` output.");
	return {
		versionId,
		previewUrl,
		workerName,
		output
	};
}
function buildWranglerVersionUploadArgs(options) {
	const args = ["versions", "upload"];
	const env = options.env || (options.preview ? "preview" : void 0);
	if (options.config) args.push("--config", options.config);
	if (options.name) args.push("--name", options.name);
	if (env) args.push("--env", validateWranglerEnvName(env));
	if (options.previewAlias) args.push("--preview-alias", options.previewAlias);
	return {
		args,
		env
	};
}
function buildCfVersionUploadArgs(options) {
	const mode = options.env || (options.preview ? "preview" : void 0);
	const args = [
		"workers",
		"versions",
		"create",
		"--prebuilt"
	];
	if (mode) args.push("--mode", validateWranglerEnvName(mode));
	if (options.previewAlias) args.push("--preview-alias", options.previewAlias);
	return {
		args,
		mode
	};
}
function buildWranglerVersionDeployArgs(versionTraffic, options) {
	const args = [
		"versions",
		"deploy",
		...versionTraffic.map(({ versionId, percentage }) => `${versionId}@${percentage}%`),
		"--yes"
	];
	const env = options.env || (options.preview ? "preview" : void 0);
	if (options.config) args.push("--config", options.config);
	if (options.name) args.push("--name", options.name);
	if (env) args.push("--env", validateWranglerEnvName(env));
	return {
		args,
		env
	};
}
function buildWranglerDeploymentsStatusArgs(options) {
	const args = [
		"deployments",
		"status",
		"--json"
	];
	const env = options.env || (options.preview ? "preview" : void 0);
	if (options.config) args.push("--config", options.config);
	if (options.name) args.push("--name", options.name);
	if (env) args.push("--env", validateWranglerEnvName(env));
	return {
		args,
		env
	};
}
function buildWranglerTriggersDeployArgs(options) {
	const args = ["triggers", "deploy"];
	const env = options.env || (options.preview ? "preview" : void 0);
	if (options.config) args.push("--config", options.config);
	if (options.name) args.push("--name", options.name);
	if (env) args.push("--env", validateWranglerEnvName(env));
	return {
		args,
		env
	};
}
function runWranglerCommand(root, args, execute = execFileSync, verbose = false) {
	const wranglerBin = resolveWranglerBin(root);
	const invocation = buildNodeCliInvocation(wranglerBin, args);
	const execOpts = {
		cwd: root,
		stdio: "pipe",
		encoding: "utf-8",
		shell: false
	};
	const output = execute(invocation.file, invocation.args, execOpts);
	if (verbose && output.trim()) for (const line of output.trim().split("\n")) console.log(`  ${line}`);
	return output;
}
/**
* cf writes its log, including `Worker Version ID:` and deployed URLs, to stderr and only JSON
* results to stdout, so `output` holds both streams and `stdout` stays parseable as JSON.
*/
function runCfCommand(root, args, execute = spawnSync, verbose = false) {
	const invocation = buildNodeCliInvocation(resolveCfBin(root), args);
	const result = execute(invocation.file, invocation.args, {
		cwd: root,
		stdio: "pipe",
		encoding: "utf-8",
		shell: false
	});
	const stdout = result.stdout ?? "";
	const stderr = result.stderr ?? "";
	if (result.error) throw Object.assign(result.error, {
		status: result.status,
		signal: result.signal,
		stdout,
		stderr
	});
	if (result.status !== 0) throw Object.assign(/* @__PURE__ */ new Error(`Command failed: ${[invocation.file, ...invocation.args].join(" ")}\n${stderr}`), {
		status: result.status,
		signal: result.signal,
		stdout,
		stderr
	});
	const output = [stdout, stderr].filter(Boolean).join("\n");
	if (verbose && output.trim()) for (const line of output.trim().split("\n")) console.log(`  ${line}`);
	return {
		stdout,
		output
	};
}
function errorText(error) {
	if (!error || typeof error !== "object") return String(error);
	const parts = error instanceof Error ? [error.message] : [];
	const record = error;
	for (const field of [
		"stdout",
		"stderr",
		"output"
	]) {
		const value = record[field];
		if (Array.isArray(value)) parts.push(...value.filter((entry) => typeof entry === "string" || Buffer.isBuffer(entry)).map((entry) => entry.toString()));
		else if (typeof value === "string" || Buffer.isBuffer(value)) parts.push(value.toString());
	}
	return parts.join("\n");
}
function isMissingWorkerVersionUploadError(error) {
	return /cannot upload a new version of a Worker that does not yet exist/i.test(errorText(error));
}
function withInitialDeployRequiredMessage() {
	return /* @__PURE__ */ new Error("Version upload needs an existing Cloudflare Worker. Run `vinext-cloudflare deploy` once normally to create the Worker, then rerun the version-based deploy.");
}
function parseDeploymentVersions(value) {
	const deployment = Array.isArray(value) ? value.at(-1) : value;
	if (!isRecord(deployment) || !Array.isArray(deployment.versions)) return [];
	const versions = [];
	for (const version of deployment.versions) {
		if (!isRecord(version)) continue;
		const versionId = version.version_id;
		const percentage = version.percentage;
		if (typeof versionId !== "string" || typeof percentage !== "number") continue;
		versions.push({
			versionId,
			percentage
		});
	}
	return versions;
}
function parseWranglerDeploymentStatusOutput(output) {
	const parsed = parseJsonObject(output);
	if (!parsed) throw new Error("Could not parse `wrangler deployments status --json` output.");
	return {
		deploymentId: findStringInRecord(Array.isArray(parsed) ? parsed.at(-1) : parsed, [
			"id",
			"deployment_id",
			"deploymentId"
		]),
		versions: parseDeploymentVersions(parsed),
		output
	};
}
/** The first entry is the deployment currently serving traffic. */
function parseCfDeploymentStatusOutput(output) {
	const parsed = parseJsonObject(output);
	if (!isRecord(parsed) || !Array.isArray(parsed.deployments) || !parsed.deployments.length) throw new Error("Could not parse the active deployment from `cf workers deployments list` output.");
	const current = parsed.deployments[0];
	const deploymentId = findStringInRecord(current, [
		"id",
		"deployment_id",
		"deploymentId"
	]);
	const versions = parseDeploymentVersions(current);
	if (!deploymentId || !versions.length) throw new Error("The active `cf workers deployments list` entry is missing its ID or versions.");
	return {
		deploymentId,
		versions,
		output
	};
}
function runCfDeploymentStatus(root, options, execute = spawnSync) {
	const { stdout } = runCfCommand(root, [
		"workers",
		"deployments",
		"list",
		"--worker",
		options.name,
		...options.env ? ["--mode", validateWranglerEnvName(options.env)] : []
	], execute, options.verbose);
	return parseCfDeploymentStatusOutput(stdout);
}
function runCfVersionDeploy(root, versionTraffic, options, _phase = "promote-uploaded", execute = spawnSync) {
	const versions = versionTraffic.map(({ versionId, percentage }) => ({
		version_id: versionId,
		percentage
	}));
	const { output } = runCfCommand(root, [
		"workers",
		"deployments",
		"create",
		"--worker",
		options.name,
		"--strategy",
		"percentage",
		"--versions",
		JSON.stringify(versions),
		...options.env ? ["--mode", validateWranglerEnvName(options.env)] : []
	], execute, options.verbose);
	return {
		deployedUrl: parseWorkersDevUrl(output),
		output
	};
}
function runCfTriggersDeploy(root, options, execute = spawnSync) {
	const { output } = runCfCommand(root, [
		"workers",
		"triggers",
		"deploy",
		"--prebuilt",
		...options.env ? ["--mode", validateWranglerEnvName(options.env)] : []
	], execute, options.verbose);
	return {
		deployedUrl: parseCdnWarmupDeploymentUrl(output),
		output
	};
}
function runWranglerVersionUpload(root, options, execute = execFileSync) {
	const { args, env } = buildWranglerVersionUploadArgs(options);
	if (env) console.log(`\n  Uploading Worker version for env: ${env}...`);
	else console.log("\n  Uploading Worker version for production...");
	try {
		const upload = parseWranglerVersionUploadOutput(runWranglerCommand(root, args, execute, options.verbose === true));
		console.log(`  Worker version ID: ${upload.versionId}`);
		return upload;
	} catch (error) {
		if (isMissingWorkerVersionUploadError(error)) throw withInitialDeployRequiredMessage();
		throw error;
	}
}
function runCfVersionUpload(root, options, execute = spawnSync) {
	const workerName = readBuildOutputWorkerName(root);
	const { args, mode } = buildCfVersionUploadArgs(options);
	console.log(mode ? `\n  Uploading Worker Build Output in mode: ${mode}...` : "\n  Uploading Worker Build Output...");
	try {
		return {
			...parseWranglerVersionUploadOutput(runCfCommand(root, args, execute, options.verbose === true).output),
			workerName
		};
	} catch (error) {
		if (isMissingWorkerVersionUploadError(error)) throw withInitialDeployRequiredMessage();
		throw error;
	}
}
function runWranglerVersionDeploy(root, versionTraffic, options, phase = "promote-uploaded", execute = execFileSync) {
	const { args, env } = buildWranglerVersionDeployArgs(versionTraffic, options);
	const target = env ? `env: ${env}` : "production";
	if (phase === "stage") console.log(`\n  Staging uploaded Worker version at 0% for CDN warmup in ${target}...`);
	else if (phase === "promote-warmed") console.log(`\n  Promoting warmed Worker version to ${target}...`);
	else console.log(`\n  Promoting uploaded Worker version to ${target}...`);
	const output = runWranglerCommand(root, args, execute, options.verbose === true);
	return {
		deployedUrl: parseWorkersDevUrl(output),
		output
	};
}
function runWranglerDeploymentStatus(root, options, execute = execFileSync) {
	const { args, env } = buildWranglerDeploymentsStatusArgs(options);
	if (options.verbose) {
		if (env) console.log(`\n  Reading current Worker deployment for env: ${env}...`);
		else console.log("\n  Reading current Worker deployment...");
	}
	return parseWranglerDeploymentStatusOutput(runWranglerCommand(root, args, execute, options.verbose === true));
}
function runWranglerTriggersDeploy(root, options, execute = execFileSync) {
	const { args, env } = buildWranglerTriggersDeployArgs(options);
	if (env) console.log(`\n  Applying Worker triggers for env: ${env}...`);
	else console.log("\n  Applying Worker triggers...");
	const output = runWranglerCommand(root, args, execute, options.verbose === true);
	return {
		deployedUrl: parseCdnWarmupDeploymentUrl(output),
		output
	};
}
//#endregion
export { buildCfVersionUploadArgs, buildWranglerDeploymentsStatusArgs, buildWranglerTriggersDeployArgs, buildWranglerVersionDeployArgs, buildWranglerVersionUploadArgs, parseCfDeploymentStatusOutput, parseUploadedWorkerName, parseVersionId, parseWorkersDevUrl, parseWranglerDeploymentStatusOutput, parseWranglerVersionUploadOutput, readBuildOutputWorkerName, runCfDeploymentStatus, runCfTriggersDeploy, runCfVersionDeploy, runCfVersionUpload, runWranglerDeploymentStatus, runWranglerTriggersDeploy, runWranglerVersionDeploy, runWranglerVersionUpload };
