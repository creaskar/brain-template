import { describe, expect, it } from "vitest";
import type { OrganizationAccess } from "../template/scripts/lib/access.ts";
import { listAccessDrift } from "../template/scripts/lib/access.ts";
import { readPublishedAccess } from "../template/scripts/lib/access-github.ts";
import {
	type AccessPlanItem,
	type PublishedOrganization,
	buildAccessPlan,
	listMissingItems,
	toApiPermission,
} from "../template/scripts/lib/access-plan.ts";
import type { GhRunner } from "../template/scripts/lib/gh.ts";

const wanted: OrganizationAccess = {
	settings: {
		two_factor_required: true,
		default_repository_permission: "none",
		members_can_create_repositories: false,
	},
	owners: ["director"],
	teams: {
		owners: { members: ["director"], repositories: { brain: "maintain", core: "maintain" } },
		contributors: { members: ["dev"], repositories: { core: "write" } },
	},
	outside_collaborators: { helper: { core: "write" } },
};

/** An organization that already has everything `wanted` declares. */
function buildMatching(): PublishedOrganization {
	return {
		...structuredClone(wanted),
		viewer: "director",
		members: ["director", "dev"],
		repositories: ["brain", "core"],
		invitations: [],
		repository_invitations: [],
		email_invitations: [],
	};
}

/** A new organization: only its owner, its repositories, and GitHub's defaults. */
function buildEmpty(): PublishedOrganization {
	return {
		viewer: "Director",
		settings: {
			two_factor_required: false,
			default_repository_permission: "read",
			members_can_create_repositories: true,
		},
		owners: ["director"],
		teams: {},
		outside_collaborators: {},
		members: ["director", "old-member"],
		repositories: ["brain", "core"],
		invitations: [],
		repository_invitations: [],
		email_invitations: [],
	};
}

function findItem(items: AccessPlanItem[], name: string): AccessPlanItem {
	const item = items.find((candidate) => candidate.name === name);
	if (!item) throw new Error(`no item ${name} in the plan`);
	return item;
}

describe("buildAccessPlan", () => {
	it("finds everything present in an organization that matches the file", () => {
		const plan = buildAccessPlan("example", wanted, buildMatching());
		expect(plan.items.every((item) => item.present)).toBe(true);
		expect(plan.items.flatMap((item) => item.commands)).toEqual([]);
		expect(listMissingItems(plan)).toEqual([]);
	});

	it("lists the settings, the owners, each team and the collaborators in that order", () => {
		const plan = buildAccessPlan("example", wanted, buildEmpty());
		const kinds = plan.items.filter((item) => item.kind !== "extra").map((item) => item.kind);
		expect([...new Set(kinds)]).toEqual([
			"settings",
			"owner",
			"team",
			"team-member",
			"team-repository",
			"team-creator",
			"outside-collaborator",
		]);
		const team = findItem(plan.items, "contributors");
		expect(team.commands).toEqual([
			{
				file: "gh",
				args: [
					"api",
					"-X",
					"POST",
					"orgs/example/teams",
					"-f",
					"name=contributors",
					"-f",
					"privacy=closed",
				],
			},
		]);
		expect(findItem(plan.items, "contributors/core").commands[0]?.args).toContain(
			"permission=push",
		);
	});

	it("takes whoever creates a team out of it, only if the file does not name them", () => {
		const plan = buildAccessPlan("example", wanted, buildEmpty());
		const creators = plan.items.filter((item) => item.kind === "team-creator");
		expect(creators.map((item) => item.name)).toEqual(["contributors/director"]);
		expect(creators[0]?.commands.map(({ args }) => args.join(" "))).toEqual([
			"api -X DELETE orgs/example/teams/contributors/memberships/director",
		]);
	});

	it("takes nobody out of a team that already exists", () => {
		const published = buildEmpty();
		published.teams.contributors = { members: ["director"], repositories: {} };
		const plan = buildAccessPlan("example", wanted, published);
		expect(plan.items.some((item) => item.kind === "team-creator")).toBe(false);
		expect(findItem(plan.items, "team-member contributors/director")).toMatchObject({
			kind: "extra",
			commands: [],
		});
	});

	it("never carries a command for an extra, and counts who would lose access", () => {
		const published = buildEmpty();
		published.teams.legacy = { members: ["old-member"], repositories: { core: "admin" } };
		published.outside_collaborators.guest = { brain: "read" };
		const plan = buildAccessPlan("example", wanted, published);
		const extras = plan.items.filter((item) => item.kind === "extra");
		expect(extras.map((item) => item.name)).toEqual([
			"settings.default_repository_permission",
			"settings.members_can_create_repositories",
			"team legacy",
			"outside-collaborator guest",
			"member old-member",
		]);
		expect(extras.every((item) => item.commands.length === 0 && !item.present)).toBe(true);
		expect(extras[0]?.note).toContain("takes access from 1 member(s)");
		expect(
			extras.every((item) => item.note?.includes("declares it in 00-company/access.yaml")),
		).toBe(true);
		expect(listMissingItems(plan).some((item) => item.kind === "extra")).toBe(false);
	});

	it("takes a role higher on GitHub than in the file as an extra, and raises a lower one", () => {
		const published = buildMatching();
		published.teams.owners = {
			members: ["director"],
			repositories: { brain: "admin", core: "read" },
		};
		const items = buildAccessPlan("example", wanted, published).items;
		expect(findItem(items, "team-repository owners/brain")).toMatchObject({
			kind: "extra",
			commands: [],
		});
		expect(findItem(items, "owners/core").commands[0]?.args).toContain("permission=maintain");
	});

	it("leaves the 2FA requirement and a new owner to a person, with the page that says why", () => {
		const published = buildEmpty();
		published.owners = [];
		const items = buildAccessPlan("example", wanted, published).items;
		for (const name of ["two_factor_required", "director"]) {
			const item = findItem(items, name);
			expect(item.commands).toEqual([]);
			expect(item.manual?.docs).toMatch(/^https:\/\/docs\.github\.com\//);
		}
		expect(listMissingItems({ organization: "example", items }).map((item) => item.name)).toContain(
			"two_factor_required",
		);
	});

	it("counts a pending invitation as done and does not send a failed one again", () => {
		const published = buildMatching();
		published.teams.contributors = { members: [], repositories: { core: "write" } };
		published.members = ["director"];
		published.invitations = [
			{ login: "dev", role: "direct_member", teams: ["contributors"], failed: false },
		];
		expect(
			findItem(buildAccessPlan("example", wanted, published).items, "contributors/dev"),
		).toMatchObject({
			kind: "invitation",
			present: true,
		});
		published.invitations = [
			{
				login: "dev",
				role: "direct_member",
				teams: [],
				failed: true,
				failed_reason: "Invitation expired",
			},
		];
		const failed = findItem(
			buildAccessPlan("example", wanted, published).items,
			"contributors/dev",
		);
		expect(failed).toMatchObject({ kind: "invitation", present: false, commands: [] });
		expect(failed.note).toContain("Invitation expired");
	});

	it("adds a member to a team even when an old invitation of theirs failed", () => {
		const published = buildMatching();
		published.teams.contributors = { members: [], repositories: { core: "write" } };
		published.invitations = [{ login: "dev", role: "direct_member", teams: [], failed: true }];
		const item = findItem(buildAccessPlan("example", wanted, published).items, "contributors/dev");
		expect(item.kind).toBe("team-member");
		expect(item.commands).toHaveLength(1);
	});

	it("takes an invitation as an owner as an extra unless the file makes them one", () => {
		const published = buildMatching();
		published.teams.contributors = { members: [], repositories: { core: "write" } };
		published.members = ["director"];
		for (const teams of [["contributors"], []]) {
			published.invitations = [{ login: "dev", role: "admin", teams, failed: false }];
			const { items } = buildAccessPlan("example", wanted, published);
			const extras = items.filter((item) => item.kind === "extra");
			expect(extras).toHaveLength(1);
			expect(extras[0]).toMatchObject({ commands: [], present: false });
			expect(extras[0]?.note).toContain("invited as an owner on GitHub");
		}
		const owners = { ...wanted, owners: ["director", "dev"] };
		published.invitations = [
			{ login: "dev", role: "admin", teams: ["contributors"], failed: false },
		];
		const { items } = buildAccessPlan("example", owners, published);
		expect(findItem(items, "dev")).toMatchObject({ kind: "owner", present: true });
		expect(findItem(items, "contributors/dev").present).toBe(true);
	});

	it("names an invitation that does not make them a member, without sending another", () => {
		const published = buildMatching();
		published.teams.contributors = { members: [], repositories: { core: "write" } };
		published.members = ["director"];
		published.invitations = [
			{ login: "dev", role: "billing_manager", teams: ["contributors"], failed: false },
		];
		const item = findItem(buildAccessPlan("example", wanted, published).items, "contributors/dev");
		expect(item).toMatchObject({ kind: "invitation", present: false, commands: [] });
		expect(item.note).toContain("billing_manager");
	});

	it("compares the role of a collaborator's invitation with the file's", () => {
		const published = buildMatching();
		published.outside_collaborators = {};
		const invite = (role: string) => {
			published.repository_invitations = [
				{ login: "helper", repository: "core", role, expired: false },
			];
			return buildAccessPlan("example", wanted, published).items;
		};
		for (const role of ["admin", "moderate"]) {
			expect(findItem(invite(role), "invitation helper/core")).toMatchObject({
				kind: "extra",
				commands: [],
			});
		}
		const lower = findItem(invite("read"), "helper/core");
		expect(lower).toMatchObject({ present: false, commands: [] });
		expect(lower.note).toContain("invited as read, write in the file");
	});

	it("does not say every outside collaborator loses access with the 2FA requirement", () => {
		const { items } = buildAccessPlan("example", wanted, buildMatching());
		expect(findItem(items, "two_factor_required").manual?.reason).toContain(
			"any of the 1 outside collaborator(s) who do not use it",
		);
	});

	it("names a pending invitation the file does not declare as an extra", () => {
		const published = buildMatching();
		published.invitations = [
			{ login: "stranger", role: "direct_member", teams: [], failed: false },
			{ login: "dev", role: "direct_member", teams: ["owners"], failed: false },
		];
		published.repository_invitations = [
			{ login: "stranger", repository: "brain", role: "read", expired: false },
			{ login: "helper", repository: "core", role: "write", expired: false },
		];
		const extras = buildAccessPlan("example", wanted, published).items.filter(
			(item) => item.kind === "extra",
		);
		expect(extras.map((item) => item.name)).toEqual([
			"invitation stranger",
			"invitation owners/dev",
			"invitation stranger/brain",
		]);
		expect(extras.every((item) => item.commands.length === 0)).toBe(true);
	});

	it("takes a login and a repository in other capitals as the same", () => {
		const published = buildMatching();
		published.owners = ["Director"];
		published.members = ["Director", "Dev"];
		published.repositories = ["Brain", "Core"];
		published.teams = {
			owners: { members: ["Director"], repositories: { Brain: "maintain", Core: "maintain" } },
			contributors: { members: ["Dev"], repositories: { Core: "write" } },
		};
		published.outside_collaborators = { Helper: { Core: "write" } };
		const plan = buildAccessPlan("example", wanted, published);
		expect(plan.items.filter((item) => !item.present)).toEqual([]);
	});

	it("never lowers the role of a login in other capitals", () => {
		const commandsFor = (published: PublishedOrganization) =>
			buildAccessPlan("example", wanted, published).items.flatMap((item) => item.commands);

		const collaborator = buildMatching();
		collaborator.outside_collaborators = { Helper: { core: "admin" } };
		expect(commandsFor(collaborator)).toEqual([]);

		// GitHub lists a team's maintainers among its members, without their role.
		const maintainer = buildMatching();
		maintainer.teams.contributors = { members: ["Dev"], repositories: { core: "write" } };
		expect(commandsFor(maintainer)).toEqual([]);

		const invited = buildMatching();
		invited.outside_collaborators = {};
		invited.repository_invitations = [
			{ login: "Helper", repository: "core", role: "admin", expired: false },
		];
		expect(commandsFor(invited)).toEqual([]);
	});

	it("leaves to a person an outside collaborator who is already a member", () => {
		const published = buildMatching();
		published.members.push("Helper");
		published.outside_collaborators = {};
		const item = findItem(buildAccessPlan("example", wanted, published).items, "helper/core");
		expect(item).toMatchObject({ present: false, commands: [] });
		expect(item.note).toContain("a member of the organization on GitHub");
	});

	it("names an invitation sent by email as an extra, with its role", () => {
		const published = buildMatching();
		published.email_invitations = [
			{ id: "8", role: "admin", repository: null },
			{ id: "9", role: "write", repository: "core" },
		];
		const extras = buildAccessPlan("example", wanted, published).items.filter(
			(item) => item.kind === "extra",
		);
		expect(extras.map((item) => item.name)).toEqual(["invitation #8", "invitation #9"]);
		expect(extras[0]?.note).toContain("invited to the organization as admin by email");
		expect(extras[1]?.note).toContain("invited to core as write by email");
		expect(extras.every((item) => item.commands.length === 0)).toBe(true);
	});

	it("sends a boolean setting as a JSON boolean", () => {
		const published = buildMatching();
		const open = {
			...wanted,
			settings: { ...wanted.settings, members_can_create_repositories: true },
		};
		const item = findItem(
			buildAccessPlan("example", open, published).items,
			"members_can_create_repositories",
		);
		expect(item.commands[0]?.args.slice(-2)).toEqual([
			"-F",
			"members_can_create_repositories=true",
		]);
	});

	it("counts a collaborator's pending invitation and does not send an expired one again", () => {
		const published = buildMatching();
		published.outside_collaborators = {};
		published.repository_invitations = [
			{ login: "helper", repository: "core", role: "write", expired: true },
		];
		expect(
			findItem(buildAccessPlan("example", wanted, published).items, "helper/core"),
		).toMatchObject({
			present: false,
			commands: [],
		});
		published.repository_invitations = [
			{ login: "helper", repository: "core", role: "write", expired: false },
		];
		expect(
			findItem(buildAccessPlan("example", wanted, published).items, "helper/core").present,
		).toBe(true);
	});

	it("waits for a repository that does not exist yet instead of failing", () => {
		const published = buildEmpty();
		published.repositories = ["core"];
		const item = findItem(buildAccessPlan("example", wanted, published).items, "owners/brain");
		expect(item).toMatchObject({ present: false, commands: [], note: "brain does not exist yet" });
	});

	it("carries no token: every command is `gh api` with a path and fields", () => {
		const plan = buildAccessPlan("example", wanted, buildEmpty());
		const args = plan.items.flatMap((item) => item.commands.flatMap((command) => command.args));
		expect(args.join(" ")).not.toMatch(/token|authorization|gh[opsu]_/i);
		expect(
			plan.items.flatMap((item) => item.commands).every((command) => command.args[0] === "api"),
		).toBe(true);
	});
});

describe("toApiPermission", () => {
	it("writes the API's names for read and write and keeps the rest", () => {
		const roles = ["read", "triage", "write", "maintain", "admin"];
		expect(roles.map((role) => toApiPermission(role))).toEqual([
			"pull",
			"triage",
			"push",
			"maintain",
			"admin",
		]);
	});
});

// Saved answers of `gh api ... --jq`, by the path each call asks for.
const SAVED: Record<string, string> = {
	user: "director\n",
	"orgs/example": JSON.stringify({
		two_factor_required: true,
		default_repository_permission: "none",
		members_can_create_repositories: false,
	}),
	"orgs/example/members?role=admin&per_page=100": "director\n",
	"orgs/example/members?per_page=100": "director\n",
	"orgs/example/teams?per_page=100": "owners\n",
	"orgs/example/teams/owners/members?per_page=100": "director\n",
	"orgs/example/teams/owners/repos?per_page=100": "brain maintain\ncore maintain\n",
	"orgs/example/repos?per_page=100": "brain\ncore\n",
	"orgs/example/outside_collaborators?per_page=100": "helper\n",
	"repos/example/brain/collaborators?affiliation=outside&per_page=100": "",
	"repos/example/core/collaborators?affiliation=outside&per_page=100": "helper write\n",
	"repos/example/brain/invitations?per_page=100": "",
	"repos/example/core/invitations?per_page=100":
		"3 guest true read\n4 - false write\n5 - true admin\n",
	"orgs/example/invitations?per_page=100": "7 dev direct_member\n8 - admin\n",
	"orgs/example/invitations/7/teams?per_page=100": "contributors\n",
	"orgs/example/failed_invitations?per_page=100": "late direct_member Invitation expired\n",
};

function readSaved(answers: Record<string, string>, args: string[]): string {
	const path = args.find((arg) => /^(?:orgs\/|repos\/|user$)/.test(arg));
	const answer = path === undefined ? undefined : answers[path];
	if (answer === undefined) throw new Error(`no saved answer for gh ${args.join(" ")}`);
	return answer;
}

const savedGh: GhRunner = (args) => readSaved(SAVED, args);

describe("readPublishedAccess", () => {
	it("reads the organization from saved GitHub answers, invitations included", () => {
		const published = readPublishedAccess(savedGh, "example");
		expect(published.teams.owners?.repositories).toEqual({ brain: "maintain", core: "maintain" });
		expect(published.outside_collaborators).toEqual({ helper: { core: "write" } });
		expect(published.invitations).toEqual([
			{ login: "dev", role: "direct_member", teams: ["contributors"], failed: false },
			{
				login: "late",
				role: "direct_member",
				teams: [],
				failed: true,
				failed_reason: "Invitation expired",
			},
		]);
		expect(published.repository_invitations).toEqual([
			{ login: "guest", repository: "core", role: "read", expired: true },
		]);
		expect(published.members).toEqual(["director"]);
	});

	it("reads the pending invitations sent by email without asking for the address", () => {
		const asked: string[] = [];
		const published = readPublishedAccess((args) => {
			asked.push(args.join(" "));
			return savedGh(args);
		}, "example");
		expect(published.email_invitations).toEqual([
			{ id: "8", role: "admin", repository: null },
			{ id: "4", role: "write", repository: "core" },
		]);
		expect(asked.join("\n")).not.toContain("email");
	});

	it("gives `--check` the same differences as before from what it reads", () => {
		const published = readPublishedAccess(savedGh, "example");
		expect(listAccessDrift(wanted, published)).toEqual(["teams: missing on GitHub: contributors"]);
		const plan = buildAccessPlan("example", wanted, published);
		expect(findItem(plan.items, "contributors/dev")).toMatchObject({
			kind: "invitation",
			present: true,
		});
	});
});
