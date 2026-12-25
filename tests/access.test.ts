import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type OrganizationAccess,
	type TeamAccess,
	listAccessDrift,
	listAccessFileErrors,
	readAccessFile,
} from "../template/scripts/lib/access.ts";

const wanted: OrganizationAccess = {
	settings: {
		two_factor_required: true,
		default_repository_permission: "none",
		members_can_create_repositories: false,
	},
	owners: ["director"],
	teams: {
		owners: { members: ["director"], repositories: { brain: "maintain", core: "maintain" } },
		readers: { members: [], repositories: { brain: "read" } },
	},
	outside_collaborators: { helper: { core: "write" } },
};

const VALID_FILE = `organization: example
settings:
  two_factor_required: true
  default_repository_permission: none
  members_can_create_repositories: false
owners: [director]
teams:
  owners:
    members: [director]
    repositories: { brain: maintain }
outside_collaborators: {}
`;

function makeBrain(access?: string): string {
	const root = mkdtempSync(join(tmpdir(), "access-"));
	cpSync(join(import.meta.dirname, "../template/schemas"), join(root, "schemas"), {
		recursive: true,
	});
	if (access !== undefined) {
		mkdirSync(join(root, "00-company"));
		writeFileSync(join(root, "00-company/access.yaml"), access);
	}
	return root;
}

function getTeam(access: OrganizationAccess, slug: string): TeamAccess {
	const team = access.teams[slug];
	if (!team) throw new Error(`no team ${slug} in the fixture`);
	return team;
}

describe("listAccessDrift", () => {
	it("finds nothing when GitHub already matches, in any order", () => {
		const published = structuredClone(wanted);
		getTeam(published, "owners").repositories = { core: "maintain", brain: "maintain" };
		expect(listAccessDrift(wanted, published)).toEqual([]);
	});

	it("takes a login in other capitals as the same person", () => {
		const published = structuredClone(wanted);
		published.owners = ["Director"];
		getTeam(published, "owners").members = ["DIRECTOR"];
		published.outside_collaborators = { Helper: { Core: "write" } };
		expect(listAccessDrift(wanted, published)).toEqual([]);
	});

	it("names each access given or taken by hand", () => {
		const published = structuredClone(wanted);
		const owners = getTeam(published, "owners");
		const readers = getTeam(published, "readers");
		published.settings.two_factor_required = false;
		published.owners.push("intruder");
		owners.repositories.core = "admin";
		owners.repositories.office = "write";
		readers.repositories = {};
		readers.members.push("someone");
		published.teams.extra = { members: [], repositories: {} };
		published.outside_collaborators.helper = { core: "admin" };
		published.outside_collaborators.guest = {};
		expect(listAccessDrift(wanted, published)).toEqual([
			"settings.two_factor_required: false on GitHub, true in the file",
			"owners: on GitHub but not in the file: intruder",
			"teams: on GitHub but not in the file: extra",
			"team owners: core is admin on GitHub, maintain in the file",
			"team owners: office is write on GitHub, not in the file",
			"team readers members: on GitHub but not in the file: someone",
			"team readers: no access to brain on GitHub, read in the file",
			"outside collaborators: on GitHub but not in the file: guest",
			"outside collaborator helper: core is admin on GitHub, write in the file",
		]);
	});

	it("says a team or a collaborator in the file is missing on GitHub", () => {
		const published = structuredClone(wanted);
		delete published.teams.readers;
		published.outside_collaborators = {};
		expect(listAccessDrift(wanted, published)).toEqual([
			"teams: missing on GitHub: readers",
			"outside collaborators: missing on GitHub: helper",
		]);
	});
});

describe("access.yaml", () => {
	it("is optional: a brain without it passes the check", () => {
		expect(listAccessFileErrors(makeBrain())).toEqual([]);
		expect(() => readAccessFile(makeBrain())).toThrow("does not exist");
	});

	it("reads a valid file", () => {
		const root = makeBrain(VALID_FILE);
		expect(listAccessFileErrors(root)).toEqual([]);
		expect(readAccessFile(root).organization).toBe("example");
	});

	it("rejects the same person or repository twice with different capitals", () => {
		const root = makeBrain(
			VALID_FILE.replace(
				"outside_collaborators: {}",
				"outside_collaborators: { Ana: { core: read }, ana: { core: read, Core: admin } }",
			),
		);
		expect(listAccessFileErrors(root)).toEqual([
			"00-company/access.yaml: /outside_collaborators names the same twice, with different capitals",
			"00-company/access.yaml: /outside_collaborators/ana names the same twice, with different capitals",
		]);
	});

	it("rejects a third owner and a role GitHub does not have", () => {
		const errors = listAccessFileErrors(
			makeBrain(
				VALID_FILE.replace("owners: [director]", "owners: [a, b, c]").replace(
					"brain: maintain",
					"brain: push",
				),
			),
		);
		expect(errors.some((error) => error.includes("/owners"))).toBe(true);
		expect(errors.some((error) => error.includes("/teams/owners/repositories/brain"))).toBe(true);
	});
});
