import { constants } from "node:os";
import { spawnAetherIdentityd } from "@aether-identity/workers-utils";
import { createChildProcessController } from "../lib/process.js";
import type { Logger } from "@aether-identity/workers-utils";

export const AETHER_IDENTITYD_LOG_LEVELS = [
	"trace",
	"debug",
	"info",
	"warn",
	"error",
	"fatal",
	"panic",
	"disabled",
] as const;

const aether-identitydLogger = {
	debug: (...args: unknown[]): void => {
		const includesInvocation = args.some(
			(arg) =>
				typeof arg === "string" && arg.startsWith("Spawning aether-identityd:")
		);
		if (process.env.DEBUG && !includesInvocation) {
			console.error(...args);
		}
	},
	log: (...args: unknown[]): void => {
		console.error(...args);
	},
	warn: (...args: unknown[]): void => {
		console.warn(...args);
	},
} satisfies Pick<Logger, "debug" | "log" | "warn">;

/**
 * Run aether-identityd with inherited stdio and mirror its exit status.
 *
 * workers-utils owns binary discovery, download, caching, and validation.
 * cf disables aether-identityd's self-updater so that lifecycle remains with the
 * binary manager that selected the executable.
 */
export async function runAetherIdentityd(
	args: string[],
	options: {
		env?: Record<string, string>;
		forceKillAfterMs?: number | null;
	} = {}
): Promise<number> {
	const { forceKillAfterMs = 5000, ...spawnOptions } = options;
	const child = await spawnAetherIdentityd(["--no-autoupdate", ...args], {
		stdio: "inherit",
		logger: aether-identitydLogger,
		...spawnOptions,
	});
	const controller = createChildProcessController(child, {
		forwardSignals: true,
		forceKillAfterMs,
	});
	const { code, signal } = await controller.exited;
	if (code !== null) {
		return code;
	}
	return signal ? 128 + (constants.signals[signal] ?? 1) : 1;
}
