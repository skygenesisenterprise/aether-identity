import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { findViteConfigPath } from "./project.js";
import fs from "node:fs";
//#region src/utils/vite-cli-invocation.ts
let buildClaimed = false;
const valued = new Set("--config -c --mode -m --logLevel -l --filter -f --configLoader --port --outDir --target --assetsDir --assetsInlineLimit".split(" "));
const optional = new Set("--base --debug -d --host --open --profile --ssr --sourcemap --minify --manifest --ssrManifest".split(" "));
const flags = new Set("--app --clearScreen --cors --emptyOutDir --experimentalBundle --force --strictPort --watch -w --help -h --version -v".split(" "));
const devOnly = new Set("--host --port --open --cors --strictPort --force --experimentalBundle".split(" "));
const buildOnly = new Set("--target --outDir --assetsDir --assetsInlineLimit --ssr --sourcemap --minify --manifest --ssrManifest --emptyOutDir --watch -w --app".split(" "));
function valueOptionName(arg) {
	const name = arg.split("=", 1)[0];
	if (!name.startsWith("-") || name.startsWith("--") || name.length <= 2) return name;
	const parts = name.slice(1).split("").map((part) => `-${part}`);
	return parts.every((part) => valued.has(part) || optional.has(part) || flags.has(part)) ? parts.at(-1) : name;
}
function consumesNext(arg, next) {
	if (arg.includes("=")) return false;
	const name = valueOptionName(arg);
	if (valued.has(name)) return true;
	if (optional.has(name)) return next !== void 0 && !next.startsWith("-");
	return flags.has(name) && /^(?:true|false)$/.test(next ?? "");
}
function parse(args, command) {
	let root;
	let mode;
	let config;
	let preflight = true;
	let uncertainRoot = false;
	let configs = 0;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--") break;
		const name = valueOptionName(arg);
		const normalized = name.startsWith("--no-") ? `--${name.slice(5)}` : name;
		const inline = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : void 0;
		const takesNext = consumesNext(arg, args[i + 1]);
		const value = inline ?? (takesNext ? args[i + 1] : void 0);
		if (name === "--config" || name === "-c") {
			configs++;
			if (command === "dev") config = value;
			else config ??= value;
		} else if (name === "--mode" || name === "-m") mode = value;
		if ((name === "--help" || name === "-h") && value !== "false" || /^-[^-]*h/.test(arg) && arg.length > 2) preflight = false;
		if (valued.has(name) && (!value || value.startsWith("-"))) {
			preflight = false;
			if (!root) uncertainRoot = true;
		}
		if ((command === "build" ? devOnly : buildOnly).has(normalized)) preflight = false;
		if (arg.startsWith("-")) {
			if (!valued.has(normalized) && !optional.has(normalized) && !flags.has(normalized) || name.startsWith("--no-") && (valued.has(normalized) || inline !== void 0) || /^-[^-]{2,}/.test(arg) && arg.slice(1).split("=", 1)[0].split("").slice(0, -1).some((part) => valued.has(`-${part}`))) {
				preflight = false;
				if (!root) uncertainRoot = true;
			}
			if (takesNext) i++;
			continue;
		}
		if (root) preflight = false;
		else root = arg;
	}
	if (configs > 1) preflight = false;
	return {
		root: uncertainRoot ? void 0 : root,
		mode,
		config,
		preflight
	};
}
function findViteRoot(command, args) {
	const { root, preflight } = parse(args, command);
	return {
		root,
		shouldPreflight: preflight
	};
}
function isViteEntry(entry) {
	return entry.endsWith("/vite/bin/vite.js") || entry.endsWith("/vite/node/cli.js") || entry.endsWith("/dist/vite/node/cli.js");
}
function commandArguments(argv) {
	const entry = toSlash(argv[1] ?? "");
	let vite = isViteEntry(entry);
	if (!vite && entry && path.basename(entry) !== "vp") try {
		vite = isViteEntry(toSlash(fs.realpathSync.native(entry)));
	} catch {}
	let args = argv.slice(2);
	if (!vite) {
		if (path.basename(entry) !== "vp") return void 0;
		if (args[0] === "-C") args = args.slice(2);
		if (args[0] === "exec" && args[1] === "vite") args = args.slice(2);
	}
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--") break;
		if (arg.startsWith("-")) {
			if (consumesNext(arg, args[i + 1])) i++;
			continue;
		}
		if (arg === "build") return {
			command: "build",
			args: args.slice(0, i).concat(args.slice(i + 1))
		};
		if (arg === "dev" || arg === "serve") return {
			command: "dev",
			args: args.slice(0, i).concat(args.slice(i + 1))
		};
		return vite && arg !== "preview" && arg !== "optimize" ? {
			command: "dev",
			args
		} : void 0;
	}
	return vite ? {
		command: "dev",
		args
	} : void 0;
}
function getViteCliInvocation(argv = process.argv) {
	const invocation = commandArguments(argv);
	if (!invocation) return void 0;
	const { root, mode, config } = parse(invocation.args, invocation.command);
	const cwd = toSlash(process.cwd());
	return {
		command: invocation.command,
		mode: mode || (invocation.command === "build" ? "production" : "development"),
		root: path.resolve(cwd, root ?? "."),
		...root ? { rootArg: root } : {},
		...config ? { configFile: path.resolve(cwd, config) } : {}
	};
}
/** Only the config loaded by the outer CLI may claim its dev lifecycle. */
function isViteCliConfigFile(configFile, inlineConfig) {
	const invocation = getViteCliInvocation();
	if (!invocation || !path.isAbsolute(configFile)) return false;
	if (inlineConfig) {
		if (inlineConfig.root !== invocation.rootArg) return false;
		if (invocation.configFile) {
			if (typeof inlineConfig.configFile !== "string" || path.resolve(toSlash(process.cwd()), inlineConfig.configFile) !== invocation.configFile) return false;
		} else if (inlineConfig.configFile !== void 0) return false;
	}
	const expected = invocation.configFile ?? findViteConfigPath(invocation.root);
	return expected !== void 0 && path.resolve(configFile) === expected;
}
function isViteCliInvocation(command, argv = process.argv) {
	return commandArguments(argv)?.command === command;
}
function claimViteCliBuildInvocation(argv = process.argv) {
	if (buildClaimed || !isViteCliInvocation("build", argv)) return false;
	buildClaimed = true;
	return true;
}
//#endregion
export { claimViteCliBuildInvocation, findViteRoot, getViteCliInvocation, isViteCliConfigFile, isViteCliInvocation, valueOptionName };
