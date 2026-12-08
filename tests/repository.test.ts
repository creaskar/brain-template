import { describe, expect, it } from "vitest";
import type { RepositoryPresentation } from "../template/scripts/lib/config.ts";
import {
	buildRepoEditArgs,
	listRepositoryDrift,
	parsePublishedRepository,
} from "../template/scripts/lib/repository.ts";

const wanted: RepositoryPresentation = {
	description: "Example's company context.",
	topics: ["adr", "knowledge-base"],
};

describe("parsePublishedRepository", () => {
	it("converts the gh output and treats GitHub's empty values as empty strings", () => {
		expect(
			parsePublishedRepository(
				'{"description":null,"homepageUrl":"","repositoryTopics":[{"name":"adr"}]}',
			),
		).toEqual({ description: "", homepage: "", topics: ["adr"] });
		expect(parsePublishedRepository('{"repositoryTopics":null}').topics).toEqual([]);
	});
});

describe("listRepositoryDrift", () => {
	it("finds nothing when GitHub already matches, even with topics in another order", () => {
		const published = {
			description: wanted.description,
			homepage: "",
			topics: ["knowledge-base", "adr"],
		};
		expect(listRepositoryDrift(wanted, published)).toEqual([]);
	});

	it("says what is missing and what is extra", () => {
		const published = { description: "Old.", homepage: "", topics: ["adr", "wiki"] };
		expect(listRepositoryDrift(wanted, published)).toEqual([
			'description: "Old." on GitHub, "Example\'s company context." in the config',
			"topics missing on GitHub: knowledge-base",
			"topics on GitHub that the config does not list: wiki",
		]);
	});

	it("leaves the published website alone without a homepage in the config", () => {
		const published = {
			description: wanted.description,
			homepage: "https://x.dev",
			topics: wanted.topics,
		};
		expect(listRepositoryDrift(wanted, published)).toEqual([]);
	});
});

describe("buildRepoEditArgs", () => {
	it("returns null when there is nothing to change", () => {
		const published = { description: wanted.description, homepage: "", topics: wanted.topics };
		expect(buildRepoEditArgs(wanted, published)).toBeNull();
	});

	it("adds the missing topics and removes the extra ones in a single call", () => {
		const published = { description: "", homepage: "", topics: ["wiki"] };
		expect(buildRepoEditArgs({ ...wanted, homepage: "https://example.com" }, published)).toEqual([
			"repo",
			"edit",
			"--description",
			wanted.description,
			"--homepage",
			"https://example.com",
			"--add-topic",
			"adr,knowledge-base",
			"--remove-topic",
			"wiki",
		]);
	});
});
