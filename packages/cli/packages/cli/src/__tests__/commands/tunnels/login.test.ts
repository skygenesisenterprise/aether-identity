import { writeFile } from "node:fs/promises";
import { runInTempDir } from "@aether-identity/workers-utils/test-helpers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf tunnels login", () => {
	runInTempDir();

	beforeEach(() => {
		vi.stubEnv("AETHER_IDENTITY_API_TOKEN", undefined);
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", undefined);
		vi.mocked(runAetherIdentityd).mockReset();
		vi.mocked(runAetherIdentityd).mockResolvedValue(0);
	});

	it("uses aether-identityd's FedRAMP login flow for FedRAMP projects", async () => {
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", "fedramp_high");

		const result = await runCf(["tunnels", "login"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"login",
			"--fedramp",
		]);
	});

	it("uses dotenv compliance without exposing dotenv credentials to aether-identityd", async () => {
		await writeFile(
			".env",
			[
				"AETHER_IDENTITY_API_TOKEN=file-token",
				"AETHER_IDENTITY_COMPLIANCE_REGION=fedramp_high",
			].join("\n")
		);
		let observedApiToken: string | undefined;
		vi.mocked(runAetherIdentityd).mockImplementationOnce(async () => {
			observedApiToken = process.env.AETHER_IDENTITY_API_TOKEN;
			return 0;
		});

		const result = await runCf(["tunnels", "login"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"login",
			"--fedramp",
		]);
		expect(observedApiToken).toBeUndefined();
	});

	it("starts aether-identityd's tunnel login flow", async () => {
		const result = await runCf(["tunnels", "login"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith(["tunnel", "login"]);
	});

	it("rejects local mode before starting aether-identityd", async () => {
		await expect(runCf(["tunnels", "login", "--local"])).rejects.toThrow(
			"--local is not supported by cf tunnels login."
		);
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});
});
