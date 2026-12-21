import { AgentOptions } from "agents";
import { Env } from "hono";
type AgentEnv<E extends Env> = NonNullable<E["Bindings"]>;
/**
 * Configuration options for the Cloudflare Agents middleware
 */
type AgentMiddlewareContext<E extends Env> = {
  /** Cloudflare Agents-specific configuration options */
  options?: AgentOptions<AgentEnv<E>>;
  /** Optional error handler for caught errors */
  onError?: (error: Error) => void;
};
/**
 * Creates a middleware for handling Cloudflare Agents WebSocket and HTTP requests
 * Processes both WebSocket upgrades and standard HTTP requests, delegating them to Cloudflare Agents
 */
declare function agentsMiddleware<E extends Env = Env>(ctx?: AgentMiddlewareContext<E>): import("hono").MiddlewareHandler<E, string, {}, Response>;
export { agentsMiddleware };
//# sourceMappingURL=index.d.ts.map