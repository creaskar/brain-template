import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	computePlanDigest,
	parseConfirmation,
	readConfirmation,
} from "../template/scripts/lib/access-confirm.ts";
import type { AccessPlan, AccessPlanItem } from "../template/scripts/lib/access-plan.ts";

const DIGEST = "a".repeat(64);
const TEAM: AccessPlanItem = {
	kind: "team",
	name: "contributors",
	present: false,
	commands: [{ file: "gh", args: ["api", "-X", "POST", "orgs/example/teams"] }],
};
const EXTRA: AccessPlanItem = { kind: "extra", name: "owner other", present: false, commands: [] };
const PLAN: AccessPlan = { organization: "example", items: [TEAM, EXTRA] };

describe("computePlanDigest", () => {
	it("is the same for the same plan, whatever the order of its keys and items", () => {
		const { commands, present, name, kind } = TEAM;
		const reordered = {
			items: [EXTRA, { commands, present, name, kind }],
			organization: "example",
		};
		expect(computePlanDigest(reordered)).toBe(computePlanDigest(PLAN));
		expect(computePlanDigest(PLAN)).toMatch(/^[0-9a-f]{64}$/);
	});

	it.each<[string, AccessPlan]>([
		["another organization", { ...PLAN, organization: "other" }],
		[
			"an extra access more",
			{ ...PLAN, items: [...PLAN.items, { ...EXTRA, name: "owner third" }] },
		],
		["an extra access less", { ...PLAN, items: [TEAM] }],
		["an item already present", { ...PLAN, items: [{ ...TEAM, present: true }, EXTRA] }],
		["another note", { ...PLAN, items: [{ ...TEAM, note: "2 people" }, EXTRA] }],
		[
			"the arguments of a command in another order",
			{
				...PLAN,
				items: [
					{
						...TEAM,
						commands: [{ file: "gh", args: ["api", "POST", "-X", "orgs/example/teams"] }],
					},
					EXTRA,
				],
			},
		],
	])("changes with %s", (_case, plan) => {
		expect(computePlanDigest(plan)).not.toBe(computePlanDigest(PLAN));
	});
});

describe("the confirmation", () => {
	const valid = { organization: "example", digest: DIGEST };

	it("reads the two values, also when they arrive in pieces", async () => {
		expect(parseConfirmation(JSON.stringify(valid))).toEqual(valid);
		const text = `${JSON.stringify(valid)}\n`;
		async function* chunks() {
			yield Buffer.from(text.slice(0, 20));
			yield await Promise.resolve(Buffer.from(text.slice(20)));
		}
		expect(await readConfirmation(chunks())).toEqual(valid);
	});

	it.each([
		["nothing", ""],
		["broken JSON", '{ "organization": "example"'],
		["null", "null"],
		["a list", JSON.stringify(["example", DIGEST])],
		["a missing digest", JSON.stringify({ organization: "example" })],
		["a key more", JSON.stringify({ ...valid, commands: ["x"] })],
		["a digest that is not one", JSON.stringify({ ...valid, digest: "yes" })],
		["a name that is not text", JSON.stringify({ ...valid, organization: 1 })],
		["more than 4 KB", JSON.stringify({ ...valid, organization: "e".repeat(5000) })],
	])("refuses %s", (_case, text) => {
		expect(parseConfirmation(text)).toBeNull();
	});
});

// Each case starts Node, which on a busy machine can take longer than Vitest's 5 seconds.
describe("access:sync --confirm-from-stdin", { timeout: 30_000 }, () => {
	const script = join(import.meta.dirname, "../template/scripts/access-sync.ts");
	const confirmation = JSON.stringify({ organization: "example", digest: DIGEST });

	/** Runs the script in a folder without `access.yaml` and without `gh` in the path. */
	function runScript(args: string[], input: string, claudeCode = "") {
		const result = spawnSync(process.execPath, [script, ...args], {
			cwd: mkdtempSync(join(tmpdir(), "access-confirm-")),
			encoding: "utf8",
			input,
			env: { ...process.env, PATH: "", Path: "", CLAUDECODE: claudeCode },
		});
		return { code: result.status, output: result.stdout + result.stderr };
	}

	it("refuses an agent of Claude Code, and says who runs it", () => {
		const { code, output } = runScript(["--apply", "--confirm-from-stdin"], confirmation, "1");
		expect(code).toBe(1);
		expect(output).toContain("open the program yourself, outside Claude");
	});

	it.each(["", "example", JSON.stringify({ organization: "example" })])(
		"refuses %j before it reads the file or GitHub",
		(input) => {
			const { code, output } = runScript(["--apply", "--confirm-from-stdin"], input);
			expect(code).toBe(1);
			expect(output).toContain("Nothing changed.");
			expect(output).not.toContain("access.yaml does not exist");
		},
	);

	it("goes on to read the file with a valid one", () => {
		const { code, output } = runScript(["--apply", "--confirm-from-stdin"], confirmation);
		expect(code).toBe(1);
		expect(output).toContain("access.yaml does not exist");
	});

	it.each([[["--confirm-from-stdin"]], [["--plan", "--confirm-from-stdin"]]])(
		"only goes with --apply: %j",
		(args) => {
			const { code, output } = runScript(args, confirmation);
			expect(code).toBe(1);
			expect(output).toContain("Usage:");
		},
	);
});
