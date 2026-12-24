import { describe, expect, it } from "vitest";
import type { OrganizationAccess } from "../template/scripts/lib/access.ts";
import { applyAccessPlan } from "../template/scripts/lib/access-apply.ts";

const wanted: OrganizationAccess = {
	settings: {
		two_factor_required: true,
		default_repository_permission: "none",
		members_can_create_repositories: false,
	},
	owners: ["director"],
	teams: { contributors: { members: ["dev"], repositories: { core: "write" } } },
	outside_collaborators: {},
};

/** An organization with its owner, one repository and no team, as `gh api ... --jq` answers. */
function buildAnswers(basePermission = "none"): Record<string, string> {
	return {
		"orgs/example": JSON.stringify({
			...wanted.settings,
			default_repository_permission: basePermission,
		}),
		"orgs/example/members?role=admin&per_page=100": "director\n",
		"orgs/example/members?per_page=100": "director\n",
		"orgs/example/teams?per_page=100": "",
		"orgs/example/repos?per_page=100": "core\n",
		"orgs/example/outside_collaborators?per_page=100": "",
		"repos/example/core/invitations?per_page=100": "",
		"orgs/example/invitations?per_page=100": "",
		"orgs/example/failed_invitations?per_page=100": "",
	};
}

/** What the reads answer once the team exists with its role and its member. */
const APPLIED = {
	"orgs/example/members?per_page=100": "director\ndev\n",
	"orgs/example/teams?per_page=100": "contributors\n",
	"orgs/example/teams/contributors/members?per_page=100": "dev\n",
	"orgs/example/teams/contributors/repos?per_page=100": "core write\n",
};

const COMMANDS = [
	"POST orgs/example/teams",
	"PUT orgs/example/teams/contributors/memberships/dev",
	"PUT orgs/example/teams/contributors/repos/example/core",
];

/** Runs `--apply` whole; the reads change to `applied` once the last command has run. */
async function run(options: {
	typed: string | null;
	answers?: Record<string, string>;
	applied?: Record<string, string>;
}) {
	const answers = options.answers ?? buildAnswers();
	const written: string[] = [];
	const lines: string[] = [];
	const complete = await applyAccessPlan(
		"example",
		wanted,
		(args) => {
			if (args[1] === "-X") {
				written.push(`${String(args[2])} ${String(args[3])}`);
				if (written.length === COMMANDS.length) Object.assign(answers, options.applied);
				return "";
			}
			const answer = answers[args.find((arg) => /^(orgs|repos)\//.test(arg)) ?? ""];
			if (answer === undefined) throw new Error(`no saved answer for gh ${args.join(" ")}`);
			return answer;
		},
		{
			askOrganization: () => Promise.resolve(options.typed),
			print: (line) => lines.push(line),
			printError: (line) => lines.push(line),
		},
	);
	return { complete, written, output: lines.join("\n") };
}

describe("applyAccessPlan", () => {
	it("runs nothing without a terminal or with another name typed", async () => {
		for (const typed of [null, "", "another"]) {
			const { complete, written, output } = await run({ typed });
			expect(complete).toBe(false);
			expect(written).toEqual([]);
			expect(output).toContain("Nothing changed.");
		}
	});

	it("runs only the plan's commands, in its order, and ends complete", async () => {
		const { complete, written, output } = await run({ typed: "example", applied: APPLIED });
		expect(written).toEqual(COMMANDS);
		expect(complete).toBe(true);
		expect(output).toContain("has everything 00-company/access.yaml declares");
	});

	it("runs nothing for an extra, and says a person decides", async () => {
		const answers = { ...buildAnswers("write"), ...APPLIED };
		const { complete, written, output } = await run({ typed: "example", answers });
		expect(written).toEqual([]);
		expect(complete).toBe(true);
		expect(output).toContain("extra  extra settings.default_repository_permission");
		expect(output).toContain("1 access(es) on GitHub that the file lacks: a person decides.");
	});

	it("ends incomplete when something is still missing after the commands", async () => {
		const { complete, written, output } = await run({ typed: "example" });
		expect(written).toEqual(COMMANDS);
		expect(complete).toBe(false);
		expect(output).toContain("3 item(s) still to do.");
	});
});
