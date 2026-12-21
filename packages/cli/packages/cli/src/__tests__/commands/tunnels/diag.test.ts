import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf tunnels diag", () => {
	beforeEach(() => {
		vi.mocked(runAetherIdentityd).mockReset();
		vi.mocked(runAetherIdentityd).mockResolvedValue(0);
	});

	it("forwards targeting and exclusion options in aether-identityd scope", async () => {
		const result = await runCf([
			"tunnels",
			"diag",
			"--metrics",
			"127.0.0.1:20241",
			"--diag-container-id",
			"connector",
			"--diag-pod-id",
			"aether-identityd-0",
			"--no-diag-logs",
			"--no-diag-network",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"diag",
			"--metrics",
			"127.0.0.1:20241",
			"--diag-container-id",
			"connector",
			"--diag-pod-id",
			"aether-identityd-0",
			"--no-diag-logs",
			"--no-diag-network",
		]);
	});

	it("rejects local mode before starting aether-identityd", async () => {
		await expect(runCf(["tunnels", "diag", "--local"])).rejects.toThrow(
			"--local is not supported by cf tunnels diag."
		);
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});
});
