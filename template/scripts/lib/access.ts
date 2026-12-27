// Who holds each level of the GitHub organization comes from `00-company/access.yaml`: an access
// given or taken by hand, outside an issue, shows up as a difference instead of staying unseen.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { listSchemaErrors } from "./schemas.ts";

export const ACCESS_FILE = "00-company/access.yaml";

/** Repository name to role, with the role names GitHub shows (`role_name`). */
export type RepositoryRoles = Record<string, string>;

export interface OrganizationSettings {
	two_factor_required: boolean;
	default_repository_permission: string;
	members_can_create_repositories: boolean;
}

export interface TeamAccess {
	members: string[];
	repositories: RepositoryRoles;
}

/** What `access.yaml` declares, and what GitHub has today once read in the same shape. */
export interface OrganizationAccess {
	settings: OrganizationSettings;
	owners: string[];
	teams: Record<string, TeamAccess>;
	outside_collaborators: Record<string, RepositoryRoles>;
}

export interface AccessFile extends OrganizationAccess {
	organization: string;
}

/** The errors of `access.yaml` against its schema; empty when it is valid or the brain has none. */
export function listAccessFileErrors(root: string): string[] {
	const path = join(root, ACCESS_FILE);
	if (!existsSync(path)) return [];
	let data: unknown;
	try {
		data = parse(readFileSync(path, "utf8"));
	} catch (error) {
		return [`${ACCESS_FILE}: ${(error as Error).message}`];
	}
	return listAccessErrors(root, data);
}

/** The errors of what `access.yaml` says or is about to say, against the brain's schema. */
export function listAccessErrors(root: string, data: unknown): string[] {
	const errors = listSchemaErrors(root, "access", data);
	if (errors.length === 0) errors.push(...listRepeatedNames(data as AccessFile));
	return errors.map((error) => `${ACCESS_FILE}: ${error}`);
}

function lowerNames(names: string[]): string[] {
	return [...new Set(names.map((name) => name.toLowerCase()))];
}

function lowerKeys<T>(record: Record<string, T>): Record<string, T> {
	return Object.fromEntries(
		Object.entries(record).map(([name, value]) => [name.toLowerCase(), value]),
	);
}

/**
 * The same access with every login and repository in lowercase. GitHub reads `Ana` and `ana` as one
 * person, and gives back the spelling it stored: compared as text, someone who has the access would
 * look as if they lacked it.
 */
export function normalizeNames(access: OrganizationAccess): OrganizationAccess {
	return {
		settings: access.settings,
		owners: lowerNames(access.owners),
		teams: Object.fromEntries(
			Object.entries(access.teams).map(([slug, team]) => [
				slug,
				{ members: lowerNames(team.members), repositories: lowerKeys(team.repositories) },
			]),
		),
		outside_collaborators: lowerKeys(
			Object.fromEntries(
				Object.entries(access.outside_collaborators).map(([login, roles]) => [
					login,
					lowerKeys(roles),
				]),
			),
		),
	};
}

/** Names written twice in one place with different capitals, which could ask for two roles. */
function listRepeatedNames(access: OrganizationAccess): string[] {
	const places: [string, string[]][] = [
		["owners", access.owners],
		["outside_collaborators", Object.keys(access.outside_collaborators)],
	];
	for (const [slug, team] of Object.entries(access.teams)) {
		places.push(
			[`teams/${slug}/members`, team.members],
			[`teams/${slug}/repositories`, Object.keys(team.repositories)],
		);
	}
	for (const [login, roles] of Object.entries(access.outside_collaborators)) {
		places.push([`outside_collaborators/${login}`, Object.keys(roles)]);
	}
	return places
		.filter(([, names]) => lowerNames(names).length < names.length)
		.map(([place]) => `/${place} names the same twice, with different capitals`);
}

/** Reads `access.yaml` and throws with every schema error when it is missing or not valid. */
export function readAccessFile(root: string): AccessFile {
	const path = join(root, ACCESS_FILE);
	if (!existsSync(path)) throw new Error(`${ACCESS_FILE} does not exist`);
	const errors = listAccessFileErrors(root);
	if (errors.length > 0) throw new Error(errors.join("; "));
	return parse(readFileSync(path, "utf8")) as AccessFile;
}

function compareLists(label: string, wanted: string[], published: string[]): string[] {
	const drift: string[] = [];
	const missing = wanted.filter((item) => !published.includes(item));
	const extra = published.filter((item) => !wanted.includes(item));
	if (missing.length > 0) drift.push(`${label}: missing on GitHub: ${missing.join(", ")}`);
	if (extra.length > 0) drift.push(`${label}: on GitHub but not in the file: ${extra.join(", ")}`);
	return drift;
}

function compareRoles(
	label: string,
	wanted: RepositoryRoles,
	published: RepositoryRoles,
): string[] {
	const drift: string[] = [];
	for (const [repository, role] of Object.entries(wanted)) {
		const current = published[repository];
		if (current === undefined)
			drift.push(`${label}: no access to ${repository} on GitHub, ${role} in the file`);
		else if (current !== role)
			drift.push(`${label}: ${repository} is ${current} on GitHub, ${role} in the file`);
	}
	for (const [repository, role] of Object.entries(published)) {
		if (!(repository in wanted))
			drift.push(`${label}: ${repository} is ${role} on GitHub, not in the file`);
	}
	return drift;
}

/** Each difference between the file and GitHub, as a line a person can act on. */
export function listAccessDrift(
	wantedAccess: OrganizationAccess,
	publishedAccess: OrganizationAccess,
): string[] {
	const wanted = normalizeNames(wantedAccess);
	const published = normalizeNames(publishedAccess);
	const drift: string[] = [];
	for (const key of Object.keys(wanted.settings) as (keyof OrganizationSettings)[]) {
		const current = published.settings[key];
		if (current !== wanted.settings[key]) {
			drift.push(
				`settings.${key}: ${String(current)} on GitHub, ${String(wanted.settings[key])} in the file`,
			);
		}
	}
	drift.push(
		...compareLists("owners", wanted.owners, published.owners),
		...compareLists("teams", Object.keys(wanted.teams), Object.keys(published.teams)),
	);
	for (const [slug, team] of Object.entries(wanted.teams)) {
		const current = published.teams[slug];
		if (!current) continue;
		drift.push(
			...compareLists(`team ${slug} members`, team.members, current.members),
			...compareRoles(`team ${slug}`, team.repositories, current.repositories),
		);
	}
	drift.push(
		...compareLists(
			"outside collaborators",
			Object.keys(wanted.outside_collaborators),
			Object.keys(published.outside_collaborators),
		),
	);
	for (const [login, roles] of Object.entries(wanted.outside_collaborators)) {
		const current = published.outside_collaborators[login];
		if (current) drift.push(...compareRoles(`outside collaborator ${login}`, roles, current));
	}
	return drift;
}
