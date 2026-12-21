import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf tunnels ready", () => {
	beforeEach(() => {
		vi.mocked(runAetherIdentityd).mockReset();
		vi.mocked(runAetherIdentityd).mockResolvedValue(0);
	});

	it("passes an explicit metrics address as a tunnel-level option", async () => {
		const result = await runCf([
			"tunnels",
			"ready",
			"--metrics",
			"127.0.0.1:20241",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"--metrics",
			"127.0.0.1:20241",
			"ready",
		]);
	});

	it("requires the metrics address expected by aether-identityd", async () => {
		await expect(runCf(["tunnels", "ready"])).rejects.toThrow(
			"Missing required argument: metrics"
		);
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});

	it("rejects local mode before starting aether-identityd", async () => {
		await expect(
			runCf(["tunnels", "ready", "--metrics", "127.0.0.1:20241", "--local"])
		).rejects.toThrow("--local is not supported by cf tunnels ready.");
		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});
});
