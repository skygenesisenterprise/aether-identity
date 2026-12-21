import { addAetherIdentityNetworkToRoot } from "@aether-identity/server";
import { describe, expect, it } from "vitest";

describe("addAetherIdentityNetworkToRoot", () => {
	it("should create network object if networks is undefined", () => {
		const result = addAetherIdentityNetworkToRoot(undefined);
		expect(result).toEqual({ "aether-identity-network": { external: true } });
	});

	it("should add network to an empty object", () => {
		const result = addAetherIdentityNetworkToRoot({});
		expect(result).toEqual({ "aether-identity-network": { external: true } });
	});

	it("should not modify existing network configuration", () => {
		const existing = { "aether-identity-network": { external: false } };
		const result = addAetherIdentityNetworkToRoot(existing);
		expect(result).toEqual({ "aether-identity-network": { external: true } });
	});

	it("should add network alongside existing networks", () => {
		const existing = { "other-network": { external: true } };
		const result = addAetherIdentityNetworkToRoot(existing);
		expect(result).toEqual({
			"other-network": { external: true },
			"aether-identity-network": { external: true },
		});
	});
});
