import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runGh } from "../template/scripts/lib/gh.ts";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const execute = vi.mocked(execFileSync);

describe("runGh", () => {
	beforeEach(() => {
		execute.mockReset();
	});

	it("passes the arguments as a list, without a shell", () => {
		execute.mockReturnValue("answer");
		const args = ["api", "-X", "POST", "orgs/example/teams", "-f", "name=a; echo b"];
		expect(runGh(args)).toBe("answer");
		const [file, passed, options] = execute.mock.calls[0] ?? [];
		expect(file).toBe("gh");
		expect(passed).toEqual(args);
		expect(options).not.toHaveProperty("shell");
	});

	it("throws what gh said, and names the call", () => {
		execute.mockImplementation(() => {
			throw Object.assign(new Error("Command failed"), { stderr: "HTTP 403: Forbidden\n" });
		});
		expect(() => runGh(["api", "orgs/example"])).toThrow(
			"gh api orgs/example failed: HTTP 403: Forbidden",
		);
	});
});
