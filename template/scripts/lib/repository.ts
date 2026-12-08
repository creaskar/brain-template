// How the repo is presented on GitHub (description, website and topics) comes from
// `brain.config.yaml`: a new brain is born presented, and an existing one does not drift unseen.
import type { RepositoryPresentation } from "./config.ts";

/** What GitHub has published today, normalized. */
export interface PublishedRepository {
	description: string;
	homepage: string;
	topics: string[];
}

/** The fields `pnpm repo:sync` asks `gh repo view --json` for. */
export const REPO_VIEW_FIELDS = "description,homepageUrl,repositoryTopics";

/** The output of `gh repo view --json description,homepageUrl,repositoryTopics`. */
export function parsePublishedRepository(json: string): PublishedRepository {
	const data = JSON.parse(json) as {
		description?: string | null;
		homepageUrl?: string | null;
		repositoryTopics?: { name: string }[] | null;
	};
	return {
		description: data.description ?? "",
		homepage: data.homepageUrl ?? "",
		topics: (data.repositoryTopics ?? []).map((topic) => topic.name),
	};
}

/** Each difference between the config and GitHub, as a line a person can act on. */
export function listRepositoryDrift(
	wanted: RepositoryPresentation,
	published: PublishedRepository,
): string[] {
	const drift: string[] = [];
	if (wanted.description !== published.description) {
		drift.push(
			`description: "${published.description}" on GitHub, "${wanted.description}" in the config`,
		);
	}
	// Without `homepage` in the config, the website is not managed from here: it is neither
	// compared nor deleted.
	if (wanted.homepage !== undefined && wanted.homepage !== published.homepage) {
		drift.push(`homepage: "${published.homepage}" on GitHub, "${wanted.homepage}" in the config`);
	}
	const missing = wanted.topics.filter((topic) => !published.topics.includes(topic));
	const extra = published.topics.filter((topic) => !wanted.topics.includes(topic));
	if (missing.length > 0) drift.push(`topics missing on GitHub: ${missing.join(", ")}`);
	if (extra.length > 0)
		drift.push(`topics on GitHub that the config does not list: ${extra.join(", ")}`);
	return drift;
}

/** The `gh repo edit` arguments that leave GitHub as the config says, or `null` if it already is. */
export function buildRepoEditArgs(
	wanted: RepositoryPresentation,
	published: PublishedRepository,
): string[] | null {
	if (listRepositoryDrift(wanted, published).length === 0) return null;
	const args = ["repo", "edit", "--description", wanted.description];
	if (wanted.homepage !== undefined) args.push("--homepage", wanted.homepage);
	const missing = wanted.topics.filter((topic) => !published.topics.includes(topic));
	const extra = published.topics.filter((topic) => !wanted.topics.includes(topic));
	if (missing.length > 0) args.push("--add-topic", missing.join(","));
	if (extra.length > 0) args.push("--remove-topic", extra.join(","));
	return args;
}
