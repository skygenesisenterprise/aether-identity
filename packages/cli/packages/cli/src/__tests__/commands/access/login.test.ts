import { writeFile } from "node:fs/promises";
import { runInTempDir } from "@aether-identity/workers-utils/test-helpers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf access login", () => {
	runInTempDir();

	beforeEach(() => {
		vi.stubEnv("AETHER_IDENTITY_API_TOKEN", undefined);
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", undefined);
		vi.mocked(runAetherIdentityd).mockReset();
		vi.mocked(runAetherIdentityd).mockResolvedValue(0);
	});

	it("restores dotenv credentials before starting aether-identityd", async () => {
		await writeFile(
			".env",
			[
				"AETHER_IDENTITY_API_TOKEN=file-token",
				"AETHER_IDENTITY_COMPLIANCE_REGION=fedramp_high",
			].join("\n")
		);
		let inheritedApiToken: string | undefined;
		vi.mocked(runAetherIdentityd).mockImplementationOnce(async () => {
			inheritedApiToken = process.env.AETHER_IDENTITY_API_TOKEN;
			return 0;
		});

		const result = await runCf(["access", "login", "https://app.example.com"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"--fedramp",
			"login",
			"https://app.example.com",
		]);
		expect(inheritedApiToken).toBeUndefined();
	});

	it("uses the FedRAMP Access flow for FedRAMP projects", async () => {
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", "fedramp_high");

		const result = await runCf(["access", "login", "https://app.example.com"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"--fedramp",
			"login",
			"https://app.example.com",
		]);
	});

	it("starts the Access login flow", async () => {
		const result = await runCf(["access", "login", "https://app.example.com"]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"login",
			"https://app.example.com",
		]);
	});

	it("forwards the global quiet flag to aether-identityd login", async () => {
		const result = await runCf([
			"access",
			"login",
			"https://app.example.com",
			"--quiet",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"login",
			"--quiet",
			"https://app.example.com",
		]);
	});

	it("rejects local mode before starting aether-identityd", async () => {
		await expect(
			runCf(["access", "login", "https://app.example.com", "--local"])
		).rejects.toThrow("--local is not supported by cf access login.");
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});
});
