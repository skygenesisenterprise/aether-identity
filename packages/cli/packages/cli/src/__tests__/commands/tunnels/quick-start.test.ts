import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { runAetherIdentityd } from "../../../commands/aether-identityd.js";
import { runCf } from "../../helpers/run-cf.js";

vi.mock("../../../commands/aether-identityd.js", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	runAetherIdentityd: vi.fn(),
}));

describe("cf tunnels quick-start", () => {
	beforeEach(() => {
		vi.mocked(runAetherIdentityd).mockReset();
	});

	it("forwards quick-tunnel arguments to aether-identityd", async () => {
		vi.mocked(runAetherIdentityd).mockResolvedValueOnce(0);

		const result = await runCf([
			"tunnels",
			"quick-start",
			"http://localhost:3000",
			"--log-level",
			"trace",
		]);

		expect(result.exitCode).toBe(0);
		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"--url",
			"http://localhost:3000",
			"--loglevel",
			"trace",
		]);
	});

	it.each([
		{
			name: "repeated flags",
			flags: [
				"--allowed-mail",
				"alice@example.com",
				"--allowed-mail",
				"bob@example.com",
			],
			recipients: ["alice@example.com", "bob@example.com"],
		},
		{
			name: "comma-separated addresses",
			flags: ["--allowed-mail", "alice@example.com,bob@example.com"],
			recipients: ["alice@example.com,bob@example.com"],
		},
		{
			name: "wildcard domain",
			flags: ["--allowed-mail", "*@example.org"],
			recipients: ["*@example.org"],
		},
		{
			name: "equals-style flag",
			flags: ["--allowed-mail=alice@example.com"],
			recipients: ["alice@example.com"],
		},
	])(
		"forwards $name unchanged to aether-identityd",
		async ({ flags, recipients }) => {
			vi.mocked(runAetherIdentityd).mockResolvedValueOnce(0);

			const result = await runCf([
				"tunnels",
				"quick-start",
				"http://localhost:3000",
				...flags,
			]);

			expect(result.exitCode).toBe(0);
			expect(runAetherIdentityd).toHaveBeenCalledWith([
				"tunnel",
				"--url",
				"http://localhost:3000",
				"--loglevel",
				"info",
				...recipients.flatMap((recipient) => ["--allowed-mail", recipient]),
			]);
		}
	);

	it("accepts allowed mail before the positional URL", async () => {
		vi.mocked(runAetherIdentityd).mockResolvedValueOnce(0);

		await runCf([
			"tunnels",
			"quick-start",
			"--allowed-mail",
			"alice@example.com",
			"http://localhost:3000",
		]);

		expect(runAetherIdentityd).toHaveBeenCalledWith([
			"tunnel",
			"--url",
			"http://localhost:3000",
			"--loglevel",
			"info",
			"--allowed-mail",
			"alice@example.com",
		]);
	});

	it.each([
		["--allowed-mail"],
		["--allowed-mail", "--log-level", "debug"],
		["--allowed-mail", "alice@example.com", "--allowed-mail"],
	])("rejects a missing recipient in %j before launching", async (...flags) => {
		await expect(
			runCf(["tunnels", "quick-start", "http://localhost:3000", ...flags])
		).rejects.toThrow("Not enough arguments following: allowed-mail");

		expect(runAetherIdentityd).not.toHaveBeenCalled();
	});

	it("rejects local mode instead of silently ignoring it", async () => {
		await expect(
			runCf([
				"tunnels",
				"quick-start",
				"http://localhost:3000",
				"--local",
				"--persist-to",
				"state",
			])
		).rejects.toThrow("--local is not supported by cf tunnels quick-start.");
	});

	it("propagates aether-identityd's exit code", async () => {
		vi.mocked(runAetherIdentityd).mockResolvedValueOnce(7);

		const result = await runCf([
			"tunnels",
			"quick-start",
			"http://localhost:3000",
		]);

		expect(result.exitCode).toBe(7);
	});
});
