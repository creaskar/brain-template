import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	listForbiddenTerms,
	listForbiddenTermsInPath,
	listOpenCoreViolations,
	OPEN_CORE_EXCEPTIONS,
} from "../scripts/lib/open-core.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

describe("listOpenCoreViolations", () => {
	it("finds nothing of the office or the publisher's business in this repository", () => {
		expect(listOpenCoreViolations(ROOT)).toEqual([]);
	});
});

describe("listForbiddenTerms", () => {
	const rejected: [string, string][] = [
		["the agent office", "Read 50-operations/agent-office/agent-office.md first."],
		["the agent office", "--data agent_office=true"],
		["the office block of brain.config.yaml", "office:\n  organization: example"],
		["the office's settings file", "pnpm generate writes office.json"],
		["an office duty", "duties: [reviews_design]"],
		["an office duty", "talks_to_director"],
		["a product of the publisher", "Built on Creaskar Core."],
		["a product of the publisher", "Open it in Creaskar Studio."],
		["a private repository of the publisher", "See creaskar/office for the pages."],
		["a private repository of the publisher", "gh repo clone creaskar/core"],
		["an issue of the publisher", "As Core #239 found."],
	];

	for (const [what, text] of rejected) {
		it(`rejects ${what}: ${JSON.stringify(text)}`, () => {
			expect(listForbiddenTerms("README.md", text).join("\n")).toContain(what);
		});
	}

	it("accepts the template's own name and address, and a generic office", () => {
		const text = [
			"uvx copier copy gh:creaskar/brain-template brain",
			"Creaskar Brain Template",
			"The company's office in Madrid.",
		].join("\n");
		expect(listForbiddenTerms("README.md", text)).toEqual([]);
	});

	it("allows the template's own address and not the rest of its line", () => {
		expect(
			listForbiddenTerms("README.md", "Built on Creaskar Core, see creaskar/brain-template"),
		).toEqual(["README.md:1: «Creaskar Core» a product of the publisher (business)"]);
	});

	it("says the file, the line and the word", () => {
		expect(listForbiddenTerms("docs.md", "one\nCore #12")).toEqual([
			"docs.md:2: «Core #12» an issue of the publisher (business)",
		]);
	});

	it("finds a term in a file's name, with its dashes read as spaces", () => {
		expect(listForbiddenTermsInPath("template/creaskar-core-notes.md")).toEqual([
			"template/creaskar-core-notes.md (its name): «creaskar core» a product of the publisher (business)",
		]);
		expect(listForbiddenTermsInPath("template/README.md.jinja")).toEqual([]);
	});

	it("lets an exception name only its own part", () => {
		expect(listForbiddenTerms("CHANGELOG.md", "The agent office left.")).toEqual([]);
		expect(listForbiddenTerms("CHANGELOG.md", "Built on Creaskar Core.")).not.toEqual([]);
	});

	it("gives every exception one file and its reason", () => {
		for (const [file, exception] of Object.entries(OPEN_CORE_EXCEPTIONS)) {
			expect(file).not.toMatch(/[*/]$/);
			expect(exception.reason.length).toBeGreaterThan(10);
		}
	});
});
