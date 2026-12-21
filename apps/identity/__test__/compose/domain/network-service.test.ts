import { addAetherIdentityNetworkToService } from "@aether-identity/server";
import { describe, expect, it } from "vitest";

describe("addAetherIdentityNetworkToService", () => {
	it("should add network to an empty array", () => {
		const result = addAetherIdentityNetworkToService([]);
		expect(result).toEqual(["aether-identity-network", "default"]);
	});

	it("should not add duplicate network to an array", () => {
		const result = addAetherIdentityNetworkToService(["aether-identity-network"]);
		expect(result).toEqual(["aether-identity-network", "default"]);
	});

	it("should add network to an existing array with other networks", () => {
		const result = addAetherIdentityNetworkToService(["other-network"]);
		expect(result).toEqual(["other-network", "aether-identity-network", "default"]);
	});

	it("should add network to an object if networks is an object", () => {
		const result = addAetherIdentityNetworkToService({ "other-network": {} });
		expect(result).toEqual({
			"other-network": {},
			"aether-identity-network": {},
			default: {},
		});
	});

	it("should not duplicate default network when already present", () => {
		const result = addAetherIdentityNetworkToService(["default", "aether-identity-network"]);
		expect(result).toEqual(["default", "aether-identity-network"]);
	});
});
