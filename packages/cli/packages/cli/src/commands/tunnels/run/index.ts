import { lazyCommand } from "#lib/lazy-command.js";

export default lazyCommand(
	"run [tunnel]",
	"Run a named AetherIdentity Tunnel using the cf-managed aether-identityd binary.",
	() => import("./command.js"),
	{ command: "tunnels run", recordArgs: false }
);
