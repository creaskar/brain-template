// The first `00-company/access.yaml` of a brain: the levels every organization starts with, closed by
// default. It only writes the file: `pnpm access:sync` compares it with GitHub and applies it.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { ACCESS_FILE, type AccessFile, listAccessErrors } from "./access.ts";

export interface FirstAccessInput {
	organization: string;
	/** The login of the organization's owner, who runs the command. */
	owner: string;
	repositories: string[];
}

/** The role each team starts with on every repository; an owner needs none. */
const FIRST_TEAMS = { contributors: "write", requesters: "triage", readers: "read" } as const;

const HEADER = `# Who can do what in the GitHub organization: \`pnpm access:sync --check\` compares this file with
# GitHub and fails on any difference. A change of access changes this file first.
# A person is a member of a team, and each team has one role on each repository.
`;

/** Nobody but the owner has access: the teams start without members. */
export function buildFirstAccess({
	organization,
	owner,
	repositories,
}: FirstAccessInput): AccessFile {
	return {
		organization,
		settings: {
			two_factor_required: true,
			default_repository_permission: "none",
			members_can_create_repositories: false,
		},
		owners: [owner],
		teams: Object.fromEntries(
			Object.entries(FIRST_TEAMS).map(([slug, role]) => [
				slug,
				{
					members: [],
					repositories: Object.fromEntries(repositories.map((name) => [name, role])),
				},
			]),
		),
		outside_collaborators: {},
	};
}

/**
 * Writes the first `access.yaml` and returns `true`, or returns `false` and leaves the one the brain
 * already has as it is. It throws, without writing, when a name is not one GitHub accepts.
 */
export function ensureAccessFile(root: string, input: FirstAccessInput): boolean {
	const path = join(root, ACCESS_FILE);
	if (existsSync(path)) return false;
	const access = buildFirstAccess(input);
	const errors = listAccessErrors(root, access);
	if (errors.length > 0) throw new Error(errors.join("; "));
	mkdirSync(dirname(path), { recursive: true });
	// `wx` fails instead of replacing a file written since the check above.
	writeFileSync(path, HEADER + stringify(access), { flag: "wx" });
	return true;
}
