import {
	buildGatewayErrorsEnv,
	getGatewayErrorsImage,
} from "@aether-identity/server";
import { describe, expect, test } from "vitest";

const dockerWithImage = (image: string) =>
	({
		getContainer: () => ({
			inspect: async () => ({ Config: { Image: image } }),
		}),
	}) as unknown as Parameters<typeof getGatewayErrorsImage>[0];

describe("buildGatewayErrorsEnv", () => {
	test("passes the validated page configuration to the sidecar", () => {
		const env = buildGatewayErrorsEnv({
			AETHER_IDENTITY_GATEWAY_BRAND_NAME: "Acme",
			AETHER_IDENTITY_GATEWAY_DOCS_URL: "https://docs.example.com",
			AETHER_IDENTITY_GATEWAY_STATUS_URL: "https://status.example.com",
			AETHER_IDENTITY_GATEWAY_SUPPORT_URL: "javascript:alert(1)",
			AETHER_IDENTITY_GATEWAY_LOCALE: "fr",
			IS_CLOUD: "true",
		});

		expect(env).toContain("AETHER_IDENTITY_GATEWAY_BRAND_NAME=Acme");
		expect(env).toContain(
			"AETHER_IDENTITY_GATEWAY_DOCS_URL=https://docs.example.com/",
		);
		expect(env).toContain(
			"AETHER_IDENTITY_GATEWAY_STATUS_URL=https://status.example.com/",
		);
		expect(env).toContain("AETHER_IDENTITY_GATEWAY_LOCALE=fr");
		expect(env).toContain("AETHER_IDENTITY_GATEWAY_PORT=8080");
		expect(env).toContain("IS_CLOUD=true");
		expect(env.some((value) => value.startsWith("AETHER_IDENTITY_GATEWAY_SUPPORT_URL="))).toBe(
			false,
		);
	});

	test("uses safe defaults when no overrides are present", () => {
		const env = buildGatewayErrorsEnv({});
		expect(env).toContain("AETHER_IDENTITY_GATEWAY_BRAND_NAME=AetherIdentity");
		expect(env).toContain("AETHER_IDENTITY_GATEWAY_LOCALE=en");
		expect(env).toContain("IS_CLOUD=false");
	});
});

describe("getGatewayErrorsImage", () => {
	test("prefers the explicit sidecar image", async () => {
		const image = await getGatewayErrorsImage(
			dockerWithImage("ignored:latest"),
			undefined,
			{ AETHER_IDENTITY_GATEWAY_ERRORS_IMAGE: "node:24-alpine" },
		);
		expect(image).toBe("node:24-alpine");
	});

	test("reuses the running control-plane image", async () => {
		const image = await getGatewayErrorsImage(
			dockerWithImage("aether-identity:local"),
			undefined,
			{},
		);
		expect(image).toBe("aether-identity:local");
	});

	test("builds the image from AETHER_IDENTITY_IMAGE and AETHER_IDENTITY_VERSION", async () => {
		const image = await getGatewayErrorsImage(
			dockerWithImage("aether-identity:local"),
			"server-1",
			{
				AETHER_IDENTITY_IMAGE: "ghcr.io/example/aether-identity",
				AETHER_IDENTITY_VERSION: "v1.2.3",
			},
		);
		expect(image).toBe("ghcr.io/example/aether-identity:v1.2.3");
	});

	test("does not append a tag to an image that already has one", async () => {
		const image = await getGatewayErrorsImage(
			dockerWithImage("aether-identity:local"),
			"server-1",
			{ AETHER_IDENTITY_IMAGE: "ghcr.io/example/aether-identity:canary" },
		);
		expect(image).toBe("ghcr.io/example/aether-identity:canary");
	});
});
