import { describe, expect, it } from "vitest";
import type { AccessFile } from "../template/scripts/lib/access.ts";
import { applyAccessPlan } from "../template/scripts/lib/access-apply.ts";
import {
	type PlanConfirmation,
	computePlanDigest,
} from "../template/scripts/lib/access-confirm.ts";

const wanted: AccessFile = {
	organization: "example",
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

interface RunOptions {
	/** The name the person types, or `null` without a way to ask. */
	typed: string | null;
	/** The digest sent instead of the one of the plan shown. */
	digest?: string;
	file?: AccessFile;
	answers?: Record<string, string>;
	applied?: Record<string, string>;
	/** Changes the file or GitHub while the person reads the plan. */
	whileAsking?: (state: { file: AccessFile; answers: Record<string, string> }) => void;
	/** The command that `gh` rejects, by its place. */
	failing?: number;
}

/** Runs `--apply` whole; the reads change to `applied` once the last command has run. */
async function run(options: RunOptions) {
	const answers = options.answers ?? buildAnswers();
	const file = structuredClone(options.file ?? wanted);
	const written: string[][] = [];
	const lines: string[] = [];
	const complete = await applyAccessPlan(
		() => file,
		(args) => {
			if (args[1] === "-X") {
				if (written.length === options.failing) throw new Error("gh failed: 403");
				written.push(args);
				if (written.length === COMMANDS.length) Object.assign(answers, options.applied);
				return "";
			}
			const answer = answers[args.find((arg) => /^(orgs|repos)\//.test(arg)) ?? ""];
			if (answer === undefined) throw new Error(`no saved answer for gh ${args.join(" ")}`);
			return answer;
		},
		{
			askConfirmation: (plan): Promise<PlanConfirmation | null> => {
				const digest = options.digest ?? computePlanDigest(plan);
				options.whileAsking?.({ file, answers });
				return Promise.resolve(
					options.typed === null ? null : { organization: options.typed, digest },
				);
			},
			print: (line) => lines.push(line),
			printError: (line) => lines.push(line),
		},
	);
	const commands = written.map((args) => `${String(args[2])} ${String(args[3])}`);
	return { complete, written, commands, output: lines.join("\n") };
}

describe("applyAccessPlan", () => {
	it.each([null, "", "another"])("runs nothing when the name typed is %j", async (typed) => {
		const { complete, commands, output } = await run({ typed });
		expect(complete).toBe(false);
		expect(commands).toEqual([]);
		expect(output).toContain("Nothing changed.");
	});

	it("runs only the plan's commands, in its order, and ends complete", async () => {
		const { complete, commands, output } = await run({ typed: "example", applied: APPLIED });
		expect(commands).toEqual(COMMANDS);
		expect(complete).toBe(true);
		expect(output).toContain("has everything 00-company/access.yaml declares");
	});

	it("runs nothing with the right name and the digest of another plan", async () => {
		const { complete, commands, output } = await run({ typed: "example", digest: "0".repeat(64) });
		expect(complete).toBe(false);
		expect(commands).toEqual([]);
		expect(output).toContain("no longer the one you confirmed");
	});

	it.each<[string, NonNullable<RunOptions["whileAsking"]>]>([
		["the file gains a member", ({ file }) => file.teams.contributors?.members.push("other")],
		[
			"the file raises a role",
			({ file }) => {
				file.teams.contributors = { members: ["dev"], repositories: { core: "admin" } };
			},
		],
		[
			"the file gains a team",
			({ file }) => {
				file.teams.readers = { members: [], repositories: {} };
			},
		],
		[
			"GitHub gains an owner",
			({ answers }) => {
				answers["orgs/example/members?role=admin&per_page=100"] = "director\nother\n";
				answers["orgs/example/members?per_page=100"] = "director\nother\n";
			},
		],
	])(
		"runs nothing when %s while the person reads, and shows the new plan",
		async (_case, whileAsking) => {
			const { complete, commands, output } = await run({ typed: "example", whileAsking });
			expect(complete).toBe(false);
			expect(commands).toEqual([]);
			const [, afterwards] = output.split("Nothing changed. It is now:");
			expect(afterwards).toContain("missing  team contributors");
		},
	);

	it("stops at the command that fails, and says what was done and what was not", async () => {
		const { complete, commands, output } = await run({ typed: "example", failing: 1 });
		expect(complete).toBe(false);
		expect(commands).toEqual(COMMANDS.slice(0, 1));
		expect(output).toMatch(/ {2}added {2}team contributors\n {2}failed {2}team-member .*403/);
		expect(output).toContain("  not done  team-repository");
		expect(output).toContain("Stopped: 1 added, 2 not.");
	});

	it("passes a name that looks like a command as one argument", async () => {
		const name = "a; echo b";
		const file = { ...wanted, teams: { [name]: { members: [], repositories: {} } } };
		const { written } = await run({ typed: "example", file });
		expect(written).toHaveLength(1);
		expect(written[0]?.filter((arg) => arg.includes("echo"))).toEqual([`name=${name}`]);
	});

	it("runs nothing for an extra, and says a person decides", async () => {
		const answers = { ...buildAnswers("write"), ...APPLIED };
		const { complete, commands, output } = await run({ typed: "example", answers });
		expect(commands).toEqual([]);
		expect(complete).toBe(true);
		expect(output).toContain("extra  extra settings.default_repository_permission");
		expect(output).toContain("1 access(es) on GitHub that the file lacks: a person decides.");
	});

	it("ends incomplete when something is still missing after the commands", async () => {
		const { complete, commands, output } = await run({ typed: "example" });
		expect(commands).toEqual(COMMANDS);
		expect(complete).toBe(false);
		expect(output).toContain("3 item(s) still to do.");
	});
});
