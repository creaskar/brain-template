// What `access.yaml` still needs on GitHub, as the items `pnpm access:sync --plan` prints and
// `--apply` runs. It only ever adds: an access GitHub has and the file does not, or a role higher
// than the file's, is an `extra` item with no command, because taking an access away is a person's
// decision. The only one it undoes is its own: whoever creates a team leaves it, unless the file names
// them. Each item says whether it is present and which `gh` commands would add it.
import {
	ACCESS_FILE,
	type OrganizationAccess,
	type RepositoryRoles,
	normalizeNames,
} from "./access.ts";

/** An invitation to the organization: pending, or one GitHub marks as failed (it expired). */
export interface OrganizationInvitation {
	login: string;
	/**
	 * `direct_member`, `admin` (an owner), `billing_manager` or `hiring_manager`
	 * (https://docs.github.com/en/rest/orgs/members#list-pending-organization-invitations).
	 */
	role: string;
	/** The teams it joins once accepted. */
	teams: string[];
	failed: boolean;
	failed_reason?: string;
}

/** An invitation of an outside collaborator to one repository. */
export interface RepositoryInvitation {
	login: string;
	repository: string;
	/** The role it gives once accepted, named as `role_name` does. */
	role: string;
	expired: boolean;
}

/**
 * A pending invitation sent to an email address, so GitHub names no login. The address is not read:
 * the id is enough to find it, and the plan is printed.
 */
export interface EmailInvitation {
	id: string;
	role: string;
	/** `null` when it is to the organization. */
	repository: string | null;
}

/** What GitHub has today, with what the plan needs besides the comparison of `--check`. */
export interface PublishedOrganization extends OrganizationAccess {
	/** The login of the `gh` session, whom GitHub adds to every team it creates. */
	viewer: string;
	/** Every member of the organization, the owners included. */
	members: string[];
	repositories: string[];
	invitations: OrganizationInvitation[];
	repository_invitations: RepositoryInvitation[];
	email_invitations: EmailInvitation[];
}

export interface PlanCommand {
	file: "gh";
	args: string[];
}

export type AccessItemKind =
	| "settings"
	| "owner"
	| "team"
	| "team-creator"
	| "team-member"
	| "invitation"
	| "team-repository"
	| "outside-collaborator"
	| "extra";

/** A step only a person can take, with the page that says why. */
export interface ManualStep {
	reason: string;
	docs: string;
}

export interface AccessPlanItem {
	kind: AccessItemKind;
	name: string;
	present: boolean;
	/** What `--apply` runs; empty when it is present, for an `extra` and for a person's step. */
	commands: PlanCommand[];
	/** Why it is as it is, when the item alone does not say it. */
	note?: string;
	manual?: ManualStep;
}

export interface AccessPlan {
	organization: string;
	items: AccessPlanItem[];
}

// https://docs.github.com/en/rest/orgs/orgs#update-an-organization: the body has no 2FA parameter,
// so requiring it stays a step in the organization's settings.
const TWO_FACTOR_DOCS =
	"https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-two-factor-authentication-for-your-organization/requiring-two-factor-authentication-in-your-organization";
// https://docs.github.com/en/rest/orgs/members#set-organization-membership-for-a-user makes an owner
// with `role: admin`, but giving the highest level of the organization is not a script's call.
const OWNER_DOCS =
	"https://docs.github.com/en/organizations/managing-peoples-access-to-your-organization-with-roles/maintaining-ownership-continuity-for-your-organization";

const MEMBER_INVITATION = "direct_member";
const OWNER_INVITATION = "admin";

const REPOSITORY_ROLES = ["read", "triage", "write", "maintain", "admin"] as const;
const BASE_PERMISSIONS = ["none", "read", "write", "admin"] as const;

/**
 * The REST API writes `pull` and `push` where `role_name` says `read` and `write`
 * (https://docs.github.com/en/rest/teams/teams#add-or-update-team-repository-permissions).
 */
export function toApiPermission(role: string): string {
	if (role === "read") return "pull";
	if (role === "write") return "push";
	return role;
}

/** Negative when `a` gives less than `b`; `null` when one of them is a role this does not rank. */
function compareRank(order: readonly string[], a: string, b: string): number | null {
	const left = order.indexOf(a);
	const right = order.indexOf(b);
	return left === -1 || right === -1 ? null : left - right;
}

function ghApi(
	method: string,
	path: string,
	fields: Record<string, string | boolean> = {},
): PlanCommand {
	const args = ["api", "-X", method, path];
	for (const [key, value] of Object.entries(fields)) {
		// `-f` always sends a string, which GitHub refuses for a boolean; `-F` sends the JSON type
		// (https://cli.github.com/manual/gh_api).
		args.push(typeof value === "boolean" ? "-F" : "-f", `${key}=${String(value)}`);
	}
	return { file: "gh", args };
}

function buildItem(
	kind: AccessItemKind,
	name: string,
	present: boolean,
	commands: PlanCommand[],
	extra: Pick<AccessPlanItem, "note" | "manual"> = {},
): AccessPlanItem {
	return { kind, name, present, commands: present ? [] : commands, ...extra };
}

function buildExtra(name: string, note: string): AccessPlanItem {
	return {
		kind: "extra",
		name,
		present: false,
		commands: [],
		note: `${note}. A person takes it away on GitHub or declares it in ${ACCESS_FILE}`,
	};
}

function listSettingsItems(
	organization: string,
	wanted: OrganizationAccess,
	published: PublishedOrganization,
): AccessPlanItem[] {
	const items: AccessPlanItem[] = [];
	const nonOwners = published.members.filter((login) => !published.owners.includes(login)).length;
	const base = wanted.settings.default_repository_permission;
	const currentBase = published.settings.default_repository_permission;
	if (base === currentBase) {
		items.push(buildItem("settings", "default_repository_permission", true, []));
	} else if ((compareRank(BASE_PERMISSIONS, base, currentBase) ?? -1) < 0) {
		items.push(
			buildExtra(
				"settings.default_repository_permission",
				`${currentBase} on GitHub, ${base} in the file: lowering it takes access from ${String(nonOwners)} member(s)`,
			),
		);
	} else {
		items.push(
			buildItem("settings", "default_repository_permission", false, [
				ghApi("PATCH", `orgs/${organization}`, { default_repository_permission: base }),
			]),
		);
	}
	const create = wanted.settings.members_can_create_repositories;
	const currentCreate = published.settings.members_can_create_repositories;
	if (create === currentCreate) {
		items.push(buildItem("settings", "members_can_create_repositories", true, []));
	} else if (currentCreate) {
		items.push(
			buildExtra(
				"settings.members_can_create_repositories",
				`true on GitHub, false in the file: turning it off takes it from ${String(nonOwners)} member(s)`,
			),
		);
	} else {
		items.push(
			buildItem("settings", "members_can_create_repositories", false, [
				ghApi("PATCH", `orgs/${organization}`, { members_can_create_repositories: true }),
			]),
		);
	}
	const twoFactor = wanted.settings.two_factor_required;
	const outside = Object.keys(published.outside_collaborators).length;
	items.push(
		buildItem(
			"settings",
			"two_factor_required",
			twoFactor === published.settings.two_factor_required,
			[],
			{
				manual: {
					reason: `set it to ${String(twoFactor)} in the organization's Settings > Authentication security; requiring it removes any of the ${String(outside)} outside collaborator(s) who do not use it, and a member without it has no access until they turn it on`,
					docs: TWO_FACTOR_DOCS,
				},
			},
		),
	);
	return items;
}

function listOwnerItems(
	wanted: OrganizationAccess,
	published: PublishedOrganization,
): AccessPlanItem[] {
	const items = wanted.owners.map((login) => {
		const invited = published.invitations.some(
			(invite) => invite.login === login && !invite.failed && invite.role === OWNER_INVITATION,
		);
		if (invited && !published.owners.includes(login)) {
			return buildItem("owner", login, true, [], { note: "invited, not accepted yet" });
		}
		return buildItem("owner", login, published.owners.includes(login), [], {
			manual: { reason: `an owner of the organization makes ${login} an owner`, docs: OWNER_DOCS },
		});
	});
	for (const login of published.owners.filter((owner) => !wanted.owners.includes(owner))) {
		items.push(buildExtra(`owner ${login}`, "an owner on GitHub, not in the file"));
	}
	return items;
}

/**
 * A team member GitHub only has invited, or `null` when a command still has to add them. An
 * invitation GitHub already sent is not sent again on its own: the person may have let it lapse on
 * purpose.
 */
function buildInvitedMemberItem(
	slug: string,
	invitation: OrganizationInvitation,
	isOwner: boolean,
): AccessPlanItem | null {
	const name = `${slug}/${invitation.login}`;
	if (invitation.failed) {
		return buildItem("invitation", name, false, [], {
			note: `the invitation failed (${invitation.failed_reason ?? "expired"}): send it again by hand`,
		});
	}
	if (![MEMBER_INVITATION, OWNER_INVITATION].includes(invitation.role)) {
		return buildItem("invitation", name, false, [], {
			note: `invited as ${invitation.role}, not as a member: a person changes the invitation`,
		});
	}
	if (!invitation.teams.includes(slug)) return null;
	if (invitation.role === OWNER_INVITATION && !isOwner) {
		return buildExtra(`invitation ${name}`, "invited as an owner on GitHub, a member in the file");
	}
	return buildItem("invitation", name, true, [], { note: "invited, not accepted yet" });
}

function listTeamMemberItems(
	organization: string,
	slug: string,
	members: string[],
	owners: string[],
	published: PublishedOrganization,
): AccessPlanItem[] {
	const current = published.teams[slug]?.members ?? [];
	const items: AccessPlanItem[] = [];
	for (const login of members) {
		if (current.includes(login)) {
			items.push(buildItem("team-member", `${slug}/${login}`, true, []));
			continue;
		}
		// GitHub keeps listing an old failed invitation of someone who joined later.
		const invitation = published.members.includes(login)
			? undefined
			: published.invitations.find((invite) => invite.login === login);
		const invited = invitation && buildInvitedMemberItem(slug, invitation, owners.includes(login));
		items.push(
			invited ??
				buildItem("team-member", `${slug}/${login}`, false, [
					ghApi("PUT", `orgs/${organization}/teams/${slug}/memberships/${login}`, {
						role: "member",
					}),
				]),
		);
	}
	for (const login of current.filter((member) => !members.includes(member))) {
		items.push(buildExtra(`team-member ${slug}/${login}`, "a member on GitHub, not in the file"));
	}
	return items;
}

/** A role GitHub lacks on an existing repository: invited already, its invitation lapsed, or to add. */
function buildMissingRoleItem(
	kind: "team-repository" | "outside-collaborator",
	name: string,
	role: string,
	invitation: RepositoryInvitation | undefined,
	command: PlanCommand,
): AccessPlanItem {
	if (!invitation) return buildItem(kind, name, false, [command]);
	if (invitation.expired) {
		return buildItem(kind, name, false, [], {
			note: "the invitation expired: send it again by hand",
		});
	}
	const rank = compareRank(REPOSITORY_ROLES, invitation.role, role);
	if (rank === null || rank > 0) {
		return buildExtra(
			`invitation ${name}`,
			`invited as ${invitation.role} on GitHub, ${role} in the file`,
		);
	}
	if (rank < 0) {
		return buildItem(kind, name, false, [], {
			note: `invited as ${invitation.role}, ${role} in the file: a person changes the invitation`,
		});
	}
	return buildItem(kind, name, true, [], { note: "invited, not accepted yet" });
}

/** One item per role in `wanted`, and an `extra` for each role GitHub has above it or without it. */
function listRoleItems(
	kind: "team-repository" | "outside-collaborator",
	label: string,
	wanted: RepositoryRoles,
	current: RepositoryRoles,
	published: PublishedOrganization,
	buildCommand: (repository: string, role: string) => PlanCommand,
	findInvitation: (repository: string) => RepositoryInvitation | undefined = () => undefined,
): AccessPlanItem[] {
	const items: AccessPlanItem[] = [];
	for (const [repository, role] of Object.entries(wanted)) {
		const name = `${label}/${repository}`;
		const now = current[repository];
		const rank = now === undefined ? -1 : compareRank(REPOSITORY_ROLES, now, role);
		if (now === role) {
			items.push(buildItem(kind, name, true, []));
		} else if (rank === null || rank > 0) {
			items.push(buildExtra(`${kind} ${name}`, `${String(now)} on GitHub, ${role} in the file`));
		} else if (!published.repositories.includes(repository)) {
			// In a new organization the repositories come after its access: the item waits for it.
			items.push(buildItem(kind, name, false, [], { note: `${repository} does not exist yet` }));
		} else {
			items.push(
				buildMissingRoleItem(
					kind,
					name,
					role,
					findInvitation(repository),
					buildCommand(repository, role),
				),
			);
		}
	}
	for (const [repository, role] of Object.entries(current)) {
		if (!(repository in wanted)) {
			items.push(
				buildExtra(`${kind} ${label}/${repository}`, `${role} on GitHub, not in the file`),
			);
		}
	}
	return items;
}

function listTeamItems(
	organization: string,
	wanted: OrganizationAccess,
	published: PublishedOrganization,
): AccessPlanItem[] {
	const items: AccessPlanItem[] = [];
	for (const [slug, team] of Object.entries(wanted.teams)) {
		const exists = slug in published.teams;
		const creator = published.viewer;
		items.push(
			buildItem("team", slug, exists, [
				ghApi("POST", `orgs/${organization}/teams`, { name: slug, privacy: "closed" }),
			]),
			// GitHub makes whoever creates a team a maintainer of it, asked or not
			// (https://docs.github.com/en/rest/teams/teams#create-a-team). Only for a team this plan
			// creates: in one that exists, a member the file lacks is a person's decision.
			...(exists || team.members.includes(creator)
				? []
				: [
						buildItem(
							"team-creator",
							`${slug}/${creator}`,
							false,
							[ghApi("DELETE", `orgs/${organization}/teams/${slug}/memberships/${creator}`)],
							{ note: "taken out of the new team: GitHub adds whoever creates it" },
						),
					]),
			...listTeamMemberItems(organization, slug, team.members, wanted.owners, published),
			...listRoleItems(
				"team-repository",
				slug,
				team.repositories,
				published.teams[slug]?.repositories ?? {},
				published,
				(repository, role) =>
					ghApi("PUT", `orgs/${organization}/teams/${slug}/repos/${organization}/${repository}`, {
						permission: toApiPermission(role),
					}),
			),
		);
	}
	for (const slug of Object.keys(published.teams).filter((team) => !(team in wanted.teams))) {
		items.push(buildExtra(`team ${slug}`, "a team on GitHub, not in the file"));
	}
	return items;
}

function listOutsideItems(
	organization: string,
	wanted: OrganizationAccess,
	published: PublishedOrganization,
): AccessPlanItem[] {
	const items: AccessPlanItem[] = [];
	for (const [login, roles] of Object.entries(wanted.outside_collaborators)) {
		// GitHub does not list a member among the outside collaborators, so the role they may already
		// have on the repository is unknown, and the file's could be lower.
		if (published.members.includes(login)) {
			for (const [repository, role] of Object.entries(roles)) {
				items.push(
					buildItem("outside-collaborator", `${login}/${repository}`, false, [], {
						note: `a member of the organization on GitHub, an outside collaborator with ${role} in the file: a person decides which`,
					}),
				);
			}
			continue;
		}
		items.push(
			...listRoleItems(
				"outside-collaborator",
				login,
				roles,
				published.outside_collaborators[login] ?? {},
				published,
				(repository, role) =>
					ghApi("PUT", `repos/${organization}/${repository}/collaborators/${login}`, {
						permission: toApiPermission(role),
					}),
				(repository) =>
					published.repository_invitations.find(
						(invite) => invite.login === login && invite.repository === repository,
					),
			),
		);
	}
	const extraLogins = Object.keys(published.outside_collaborators).filter(
		(login) => !(login in wanted.outside_collaborators),
	);
	for (const login of extraLogins) {
		items.push(
			buildExtra(`outside-collaborator ${login}`, "a collaborator on GitHub, not in the file"),
		);
	}
	return items;
}

/** Members in no team of the file, and pending invitations to an access the file does not give. */
function listUndeclaredPeopleItems(
	wanted: OrganizationAccess,
	published: PublishedOrganization,
): AccessPlanItem[] {
	const declared = new Set([
		...wanted.owners,
		...Object.values(wanted.teams).flatMap((team) => team.members),
	]);
	const items = published.members
		// An owner the file lacks already has its own `extra`.
		.filter((login) => !declared.has(login) && !published.owners.includes(login))
		.map((login) => buildExtra(`member ${login}`, "a member on GitHub, not in the file"));
	for (const { login, role, teams, failed } of published.invitations) {
		if (failed) continue;
		if (!declared.has(login)) {
			items.push(
				buildExtra(`invitation ${login}`, `invited as ${role} on GitHub, not in the file`),
			);
			continue;
		}
		// Invited to one of the file's teams, the team's own item already names the level.
		const isNamedByTeam = teams.some((team) => wanted.teams[team]?.members.includes(login));
		if (role === OWNER_INVITATION && !wanted.owners.includes(login) && !isNamedByTeam) {
			items.push(
				buildExtra(`invitation ${login}`, "invited as an owner on GitHub, a member in the file"),
			);
		}
		for (const slug of teams.filter((team) => !wanted.teams[team]?.members.includes(login))) {
			items.push(
				buildExtra(`invitation ${slug}/${login}`, "invited to the team on GitHub, not in the file"),
			);
		}
	}
	for (const { login, repository, expired } of published.repository_invitations) {
		if (expired || wanted.outside_collaborators[login]?.[repository] !== undefined) continue;
		items.push(
			buildExtra(
				`invitation ${login}/${repository}`,
				"invited to the repository on GitHub, not in the file",
			),
		);
	}
	return items;
}

function listEmailInvitationItems(invitations: EmailInvitation[]): AccessPlanItem[] {
	return invitations.map(({ id, role, repository }) =>
		buildExtra(
			`invitation #${id}`,
			`invited to ${repository ?? "the organization"} as ${role} by email on GitHub, with no login to compare with the file`,
		),
	);
}

function normalizePublished(published: PublishedOrganization): PublishedOrganization {
	const lower = (name: string): string => name.toLowerCase();
	return {
		...published,
		...normalizeNames(published),
		viewer: lower(published.viewer),
		members: published.members.map((login) => lower(login)),
		repositories: published.repositories.map((repository) => lower(repository)),
		invitations: published.invitations.map((invite) => ({
			...invite,
			login: lower(invite.login),
		})),
		repository_invitations: published.repository_invitations.map((invite) => ({
			...invite,
			login: lower(invite.login),
			repository: lower(invite.repository),
		})),
	};
}

/** Every setting of `access.yaml`, in the order `--apply` takes them, with what is missing. */
export function buildAccessPlan(
	organization: string,
	wantedAccess: OrganizationAccess,
	publishedAccess: PublishedOrganization,
): AccessPlan {
	const wanted = normalizeNames(wantedAccess);
	const published = normalizePublished(publishedAccess);
	return {
		organization,
		items: [
			...listSettingsItems(organization, wanted, published),
			...listOwnerItems(wanted, published),
			...listTeamItems(organization, wanted, published),
			...listOutsideItems(organization, wanted, published),
			...listUndeclaredPeopleItems(wanted, published),
			...listEmailInvitationItems(published.email_invitations),
		],
	};
}

/** What is still to do after `--apply`: each item not present but an `extra`, a person's included. */
export function listMissingItems(plan: AccessPlan): AccessPlanItem[] {
	return plan.items.filter((item) => !item.present && item.kind !== "extra");
}
