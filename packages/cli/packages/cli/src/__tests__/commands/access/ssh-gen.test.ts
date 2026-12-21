import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf access ssh-gen", () => {
	beforeEach(() => {
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", undefined);
		vi.mocked(runAetherIdentityd).mockReset();
		vi.mocked(runAetherIdentityd).mockResolvedValue(0);
	});

	it("uses the FedRAMP Access flow for FedRAMP projects", async () => {
		vi.stubEnv("AETHER_IDENTITY_COMPLIANCE_REGION", "fedramp_high");

		const result = await runCf([
			"access",
			"ssh-gen",
			"--hostname",
			"ssh.example.com",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"--fedramp",
			"ssh-gen",
			"--hostname",
			"ssh.example.com",
		]);
	});

	it("generates a certificate through aether-identityd", async () => {
		const result = await runCf([
			"access",
			"ssh-gen",
			"--hostname",
			"ssh.example.com",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"access",
			"ssh-gen",
			"--hostname",
			"ssh.example.com",
		]);
	});

	it("requires a hostname before starting aether-identityd", async () => {
		await expect(runCf(["access", "ssh-gen"])).rejects.toThrow(
			"Missing required argument: hostname"
		);
	});

	it("rejects local mode before starting aether-identityd", async () => {
		await expect(
			runCf(["access", "ssh-gen", "--hostname", "ssh.example.com", "--local"])
		).rejects.toThrow("--local is not supported by cf access ssh-gen.");
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});

	it("propagates aether-identityd's exit code", async () => {
		vi.mocked(runAetherIdentityd).mockResolvedValueOnce(7);

		const result = await runCf([
			"access",
			"ssh-gen",
			"--hostname",
			"ssh.example.com",
		]);

		expect(result.exitCode).toBe(7);
	});
});
