import { createCommandClient } from "../../../lib/auth.js";
import { CliExit } from "../../../lib/cli-exit.js";
import { getAccountId } from "../../../lib/context.js";
import { withAetherIdentityDotEnv } from "../../../lib/dotenv.js";
import { withProgress } from "../../../lib/progress.js";
import { AETHER_IDENTITYD_LOG_LEVELS, runAetherIdentityd } from "../../aether-identityd.js";
import { getTunnelToken, resolveTunnelId } from "./client.js";
import type { CommonYargsOptions } from "../../../lib/cli-types.js";
import type { ArgumentsCamelCase, Argv, CommandModule } from "yargs";

interface TunnelRunArgs extends CommonYargsOptions {
	tunnel?: string;
	token?: string;
	"log-level": (typeof AETHER_IDENTITYD_LOG_LEVELS)[number];
}

function builder(yargs: Argv<CommonYargsOptions>): Argv<TunnelRunArgs> {
	return yargs
		.positional("tunnel", {
			type: "string",
			description: "Tunnel name or UUID; required unless --token is provided",
		})
		.option("token", {
			type: "string",
			description: "Tunnel token supplied directly to aether-identityd",
		})
		.option("log-level", {
			type: "string",
			choices: AETHER_IDENTITYD_LOG_LEVELS,
			default: "info" as const,
			description: "aether-identityd log level",
		}) as Argv<TunnelRunArgs>;
}

const command: CommandModule<CommonYargsOptions, TunnelRunArgs> = {
	command: "run [tunnel]",
	describe:
		"Run a named AetherIdentity Tunnel using the cf-managed aether-identityd binary.",
	builder,
	handler: async (argv: ArgumentsCamelCase<TunnelRunArgs>): Promise<void> => {
		if (argv.local) {
			throw new Error("--local is not supported by cf tunnels run.");
		}

		let token = argv.token;
		const tunnel = argv.tunnel;
		if (!token) {
			if (!tunnel) {
				throw new Error(
					"Either a tunnel name/UUID or --token must be provided."
				);
			}
			token = await withAetherIdentityDotEnv(argv, async () => {
				const client = await createCommandClient(argv);
				const accountId = await getAccountId();
				return withProgress("Fetching tunnel token", async () => {
					const tunnelId = await resolveTunnelId(client, accountId, tunnel);
					return getTunnelToken(client, accountId, tunnelId);
				});
			});
		}

		const args = ["tunnel", "--loglevel", argv["log-level"]];
		args.push("run");

		throw new CliExit(
			await runAetherIdentityd(args, { env: { TUNNEL_TOKEN: token } })
		);
	},
};

export default command;
