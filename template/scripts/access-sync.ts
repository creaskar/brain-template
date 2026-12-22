// Compares the GitHub organization with `00-company/access.yaml`: its settings, its owners, its
// teams with their members and roles, and its outside collaborators. With `--check` it exits with an
// error on any difference. It uses `gh` with the session of whoever runs it, which has to be an
// organization owner: only an owner reads the 2FA setting and the members of a secret team.
// It only reads. Applying the file to GitHub is a separate command that only the Director runs,
// because taking an access away is not a role's decision.
import { execFileSync } from "node:child_process";
import {
	ACCESS_FILE,
	type OrganizationAccess,
	type RepositoryRoles,
	listAccessDrift,
	readAccessFile,
} from "./lib/access.ts";

function runGh(args: string[]): string {
	try {
		return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (error) {
		const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
		console.error(`gh ${args.slice(0, 2).join(" ")} failed: ${detail}`);
		console.error("Run it with `gh auth login` as an owner of the organization.");
		process.exit(1);
	}
}

/** One line per item of a paginated list, as `jq` prints it. */
function listLines(path: string, jq: string): string[] {
	return runGh(["api", "--paginate", path, "--jq", jq])
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

/** Repository to role, from lines of `<repository> <role>`. */
function toRoles(lines: string[]): RepositoryRoles {
	return Object.fromEntries(lines.map((line) => line.split(" ") as [string, string]));
}

function readPublishedAccess(organization: string): OrganizationAccess {
	const settings = JSON.parse(
		runGh([
			"api",
			`orgs/${organization}`,
			"--jq",
			"{two_factor_required: .two_factor_requirement_enabled, default_repository_permission, members_can_create_repositories}",
		]),
	) as OrganizationAccess["settings"];
	const owners = listLines(`orgs/${organization}/members?role=admin&per_page=100`, ".[].login");
	const teams: OrganizationAccess["teams"] = {};
	for (const slug of listLines(`orgs/${organization}/teams?per_page=100`, ".[].slug")) {
		teams[slug] = {
			members: listLines(`orgs/${organization}/teams/${slug}/members?per_page=100`, ".[].login"),
			repositories: toRoles(
				listLines(
					`orgs/${organization}/teams/${slug}/repos?per_page=100`,
					String.raw`.[] | "\(.name) \(.role_name)"`,
				),
			),
		};
	}
	const outside: OrganizationAccess["outside_collaborators"] = {};
	for (const login of listLines(
		`orgs/${organization}/outside_collaborators?per_page=100`,
		".[].login",
	)) {
		outside[login] = {};
	}
	if (Object.keys(outside).length > 0) {
		for (const repository of listLines(`orgs/${organization}/repos?per_page=100`, ".[].name")) {
			const lines = listLines(
				`repos/${organization}/${repository}/collaborators?affiliation=outside&per_page=100`,
				String.raw`.[] | "\(.login) \(.role_name)"`,
			);
			for (const [login, role] of lines.map((line) => line.split(" ") as [string, string])) {
				const roles = outside[login] ?? {};
				roles[repository] = role;
				outside[login] = roles;
			}
		}
	}
	return { settings, owners, teams, outside_collaborators: outside };
}

if (!process.argv.includes("--check")) {
	console.error("Only `pnpm access:sync --check` exists: it compares and changes nothing.");
	console.error(`Change an access through its issue, and ${ACCESS_FILE} in the same issue.`);
	process.exit(1);
}

const wanted = readAccessFile(process.cwd());
const drift = listAccessDrift(wanted, readPublishedAccess(wanted.organization));
if (drift.length === 0) {
	console.log(`The organization ${wanted.organization} on GitHub matches ${ACCESS_FILE}.`);
} else {
	for (const line of drift) console.error(`  ${line}`);
	console.error(
		`${String(drift.length)} difference(s). Each access changes through its issue, and ${ACCESS_FILE} in the same issue.`,
	);
	process.exit(1);
}
