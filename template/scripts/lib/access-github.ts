// Reads the organization from GitHub in the shape `access.yaml` has, plus what the plan needs. Every
// call goes through `gh` with the session of whoever runs it: no token is passed nor printed. The
// runner comes in as an argument, so the tests answer with saved GitHub responses.
import type { OrganizationAccess, RepositoryRoles } from "./access.ts";
import type {
	EmailInvitation,
	OrganizationInvitation,
	PublishedOrganization,
	RepositoryInvitation,
} from "./access-plan.ts";

/** Runs `gh` with those arguments and returns what it printed; throws when it fails. */
export type GhRunner = (args: string[]) => string;

/** One line per item of a paginated list, as `jq` prints it. */
function listLines(runGh: GhRunner, path: string, jq: string): string[] {
	return runGh(["api", "--paginate", path, "--jq", jq])
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function splitPair(line: string): [string, string] {
	const [first = "", second = ""] = line.split(" ");
	return [first, second];
}

/** What `jq` prints for an invitation sent to an email address, which has no login. */
const NO_LOGIN = "-";

function readInvitations(
	runGh: GhRunner,
	organization: string,
): { invitations: OrganizationInvitation[]; byEmail: EmailInvitation[] } {
	const pending: OrganizationInvitation[] = [];
	const byEmail: EmailInvitation[] = [];
	for (const line of listLines(
		runGh,
		`orgs/${organization}/invitations?per_page=100`,
		String.raw`.[] | "\(.id) \(.login // "${NO_LOGIN}") \(.role)"`,
	)) {
		const [id = "", login = "", role = ""] = line.split(" ");
		if (login === NO_LOGIN) {
			byEmail.push({ id, role, repository: null });
			continue;
		}
		const teams = listLines(
			runGh,
			`orgs/${organization}/invitations/${id}/teams?per_page=100`,
			".[].slug",
		);
		pending.push({ login, role, teams, failed: false });
	}
	const failed = listLines(
		runGh,
		`orgs/${organization}/failed_invitations?per_page=100`,
		String.raw`.[] | select(.login != null) | "\(.login) \(.role) \(.failed_reason // "expired")"`,
	).map((line) => {
		const [login = "", role = "", ...reason] = line.split(" ");
		return { login, role, teams: [], failed: true, failed_reason: reason.join(" ") };
	});
	return { invitations: [...pending, ...failed], byEmail };
}

function readOutside(
	runGh: GhRunner,
	organization: string,
	repositories: string[],
): {
	outside: Record<string, RepositoryRoles>;
	invitations: RepositoryInvitation[];
	byEmail: EmailInvitation[];
} {
	const outside: Record<string, RepositoryRoles> = {};
	for (const login of listLines(
		runGh,
		`orgs/${organization}/outside_collaborators?per_page=100`,
		".[].login",
	)) {
		outside[login] = {};
	}
	const invitations: RepositoryInvitation[] = [];
	const byEmail: EmailInvitation[] = [];
	for (const repository of repositories) {
		if (Object.keys(outside).length > 0) {
			const lines = listLines(
				runGh,
				`repos/${organization}/${repository}/collaborators?affiliation=outside&per_page=100`,
				String.raw`.[] | "\(.login) \(.role_name)"`,
			);
			for (const [login, role] of lines.map((line) => splitPair(line))) {
				outside[login] = { ...outside[login], [repository]: role };
			}
		}
		for (const line of listLines(
			runGh,
			`repos/${organization}/${repository}/invitations?per_page=100`,
			String.raw`.[] | "\(.id) \(.invitee.login // "${NO_LOGIN}") \(.expired) \(.permissions)"`,
		)) {
			const [id = "", login = "", expired = "", role = ""] = line.split(" ");
			if (login !== NO_LOGIN) {
				invitations.push({ login, repository, role, expired: expired === "true" });
			} else if (expired !== "true") {
				byEmail.push({ id, role, repository });
			}
		}
	}
	return { outside, invitations, byEmail };
}

/** The organization as GitHub has it today. */
export function readPublishedAccess(runGh: GhRunner, organization: string): PublishedOrganization {
	const settings = JSON.parse(
		runGh([
			"api",
			`orgs/${organization}`,
			"--jq",
			"{two_factor_required: .two_factor_requirement_enabled, default_repository_permission, members_can_create_repositories}",
		]),
	) as OrganizationAccess["settings"];
	const owners = listLines(
		runGh,
		`orgs/${organization}/members?role=admin&per_page=100`,
		".[].login",
	);
	const members = listLines(runGh, `orgs/${organization}/members?per_page=100`, ".[].login");
	const teams: OrganizationAccess["teams"] = {};
	for (const slug of listLines(runGh, `orgs/${organization}/teams?per_page=100`, ".[].slug")) {
		teams[slug] = {
			members: listLines(
				runGh,
				`orgs/${organization}/teams/${slug}/members?per_page=100`,
				".[].login",
			),
			repositories: Object.fromEntries(
				listLines(
					runGh,
					`orgs/${organization}/teams/${slug}/repos?per_page=100`,
					String.raw`.[] | "\(.name) \(.role_name)"`,
				).map((line) => splitPair(line)),
			),
		};
	}
	const repositories = listLines(runGh, `orgs/${organization}/repos?per_page=100`, ".[].name");
	const outside = readOutside(runGh, organization, repositories);
	const invited = readInvitations(runGh, organization);
	return {
		settings,
		owners,
		teams,
		outside_collaborators: outside.outside,
		members,
		repositories,
		invitations: invited.invitations,
		repository_invitations: outside.invitations,
		email_invitations: [...invited.byEmail, ...outside.byEmail],
	};
}
