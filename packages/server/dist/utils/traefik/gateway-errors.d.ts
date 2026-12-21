import type { FileConfig } from "./file-types.js";
export declare const GATEWAY_ERRORS_CONFIG_NAME = "gateway-errors";
export declare const GATEWAY_ERRORS_MIDDLEWARE_NAME = "aether-identity-gateway-errors";
export declare const GATEWAY_ERRORS_SERVICE_NAME = "aether-identity-gateway-errors";
export declare const GATEWAY_ERRORS_ERROR_PATH = "/__aether-identity_error";
export declare const buildGatewayErrorsConfig: () => FileConfig;
export declare const writeGatewayErrorsConfig: (serverId?: string | null) => Promise<void>;
