import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../template/scripts/lib/checks.ts";
import { buildDoc, createBrain, removeBrain, writeFile, writeGenerated } from "./fixtures.ts";

const roots: string[] = [];

function brain(languages?: string[]): string {
	const root = createBrain(languages);
	roots.push(root);
	return root;
}

/** The errors of one check, or of all of them if none is named. */
function errorsOf(root: string, name?: string): string[] {
	return runChecks(root)
		.filter((result) => !name || result.name === name)
		.flatMap((result) => result.errors);
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

describe("runChecks", () => {
	it("accepts a freshly created brain, in one and in two languages", () => {
		expect(errorsOf(brain())).toEqual([]);
		expect(errorsOf(brain(["en", "es"]))).toEqual([]);
	});

	it("rejects a repo topic in the config that GitHub does not accept", () => {
		const root = brain();
		writeFile(
			root,
			"brain.config.yaml",
			[
				"schema_version: 1",
				"slug: example",
				'name: "Example"',
				'description: "Makes examples."',
				"languages: [en]",
				'owners: ["@example"]',
				"repository:",
				'  description: "Example."',
				"  topics: [Knowledge_Base]",
				"folders: {}",
				"",
			].join("\n"),
		);
		expect(errorsOf(root, "config").join("\n")).toContain("topics");
	});

	it("accepts a document with its frontmatter once the index is generated", () => {
		const root = brain();
		writeFile(root, "00-company/mission.md", buildDoc());
		writeGenerated(root);
		expect(errorsOf(root)).toEqual([]);
	});

	it("requires the frontmatter of a content document", () => {
		const root = brain();
		writeFile(root, "00-company/mission.md", "# Mission\n");
		expect(errorsOf(root, "frontmatter")).toEqual(["00-company/mission.md: missing frontmatter"]);
	});

	it("accepts a page written by a person, an agent or a script, and nothing else", () => {
		for (const source of ["human", "agent", "generated"]) {
			const root = brain();
			writeFile(root, "00-company/mission.md", buildDoc({ source }));
			expect(errorsOf(root, "frontmatter")).toEqual([]);
		}
		const root = brain();
		writeFile(root, "00-company/mission.md", buildDoc({ source: "ai" }));
		expect(errorsOf(root, "frontmatter").join("\n")).toContain("source");
	});

	it("does not let a document be more open than its folder", () => {
		const root = brain();
		writeFile(
			root,
			"60-clients/acme.md",
			buildDoc({ id: "acme", type: "client", visibility: "internal" }),
		);
		expect(errorsOf(root, "frontmatter")).toEqual([
			"60-clients/acme.md: visibility internal is more open than its folder (confidential)",
		]);
	});

	it("requires unique ids and existing related documents", () => {
		const root = brain();
		writeFile(root, "00-company/a.md", buildDoc({ related: "[ghost]" }));
		writeFile(root, "00-company/b.md", buildDoc());
		expect(errorsOf(root, "frontmatter")).toEqual([
			'00-company/b.md: id "mission" is already used by 00-company/a.md',
			'00-company/a.md: no document has id "ghost"',
		]);
	});

	it("names decisions NNNN-title with type adr", () => {
		const root = brain();
		writeFile(root, "70-decisions/use-copier.md", buildDoc({ id: "use-copier" }));
		expect(errorsOf(root, "frontmatter")).toEqual([
			"70-decisions/use-copier.md: a decision is named NNNN-title.md",
			"70-decisions/use-copier.md: a decision has type adr",
		]);
	});

	it("requires the translation, the selector on the first line and the same id", () => {
		const root = brain(["en", "es"]);
		writeFile(
			root,
			"00-company/mission.md",
			buildDoc({}, "**English** | [Español](mission.es.md)\n"),
		);
		expect(errorsOf(root, "languages")).toEqual([
			"00-company/mission.es.md: missing, translation of 00-company/mission.md",
		]);
		writeFile(root, "00-company/mission.es.md", buildDoc({ id: "other" }, "Sin selector.\n"));
		expect(errorsOf(root, "languages")).toEqual([
			"00-company/mission.es.md: the first line must be the selector [English](mission.md) | **Español**",
			"00-company/mission.md, 00-company/mission.es.md: translations with different ids",
		]);
	});

	it("in inbox/ and _generated/ requires the README translation, not the rest", () => {
		const root = brain(["en", "es"]);
		writeFile(root, "inbox/README.md", "**English** | [Español](README.es.md)\n\n# Inbox\n");
		writeFile(root, "inbox/notes.md", "Raw notes.\n");
		writeFile(root, "_generated/app/summary.md", "Generated.\n");
		expect(errorsOf(root, "languages")).toEqual([
			"inbox/README.es.md: missing, translation of inbox/README.md",
		]);
	});

	it("flags a broken link and ignores external links and code", () => {
		const root = brain();
		writeFile(
			root,
			"AGENTS.md",
			"[ok](README.md) [roto](nada.md) [web](https://example.com) `[x](y.md)`\n\n```\n[z](z.md)\n```\n",
		);
		expect(errorsOf(root, "links")).toEqual(["AGENTS.md:1: broken link nada.md"]);
	});

	it("requires the folder of a product with code and forbids one for an idea", () => {
		const root = brain();
		writeFile(
			root,
			"20-product/catalog.yaml",
			[
				"categories: [{ slug: platform, name: Platform }]",
				"products:",
				'  - { slug: core, name: Core, category: platform, status: live, owner: "@example", summary: Base. }',
				"  - { slug: lab, name: Lab, category: platform, status: idea, summary: Later., depends_on: [core] }",
				"",
			].join("\n"),
		);
		writeFile(root, "20-product/lab/notes.md", buildDoc({ id: "lab" }));
		writeGenerated(root);
		expect(errorsOf(root, "catalog")).toEqual([
			"20-product/core/overview.md: missing for a product in live",
			"20-product/lab/: a product in idea lives only in the catalog",
		]);
	});

	it("requires the owner of a product from building on", () => {
		const root = brain();
		writeFile(
			root,
			"20-product/catalog.yaml",
			[
				"categories: [{ slug: platform, name: Platform }]",
				"products:",
				"  - { slug: lab, name: Lab, category: platform, status: planned, summary: Later. }",
				"  - { slug: core, name: Core, category: platform, status: building, summary: Base. }",
				"",
			].join("\n"),
		);
		expect(errorsOf(root, "catalog").join("\n")).toContain("must have required property 'owner'");
	});

	it("dates a decision, and asks for superseded_by only on a deprecated one", () => {
		const root = brain();
		const adr = { id: "use-copier", type: "adr" };
		writeFile(root, "70-decisions/0001-use-copier.md", buildDoc(adr));
		writeFile(
			root,
			"70-decisions/0002-old.md",
			buildDoc({ ...adr, id: "old", decided: "2026-01-01", status: "deprecated" }),
		);
		writeFile(
			root,
			"70-decisions/0003-new.md",
			buildDoc({ ...adr, id: "new", decided: "2026-01-01", superseded_by: "old" }),
		);
		writeFile(root, "00-company/mission.md", buildDoc({ decided: "2026-01-01" }));
		const errors = errorsOf(root, "frontmatter").join("\n");

		expect(errors).toContain("0001-use-copier.md");
		expect(errors).toContain("0002-old.md");
		expect(errors).toContain("0003-new.md");
		expect(errors).toContain("mission.md");
	});

	it("assigns each module a repo exports to a single product", () => {
		const root = brain();
		writeFile(
			root,
			"20-product/catalog.yaml",
			[
				"categories: [{ slug: platform, name: Platform }]",
				"products:",
				"  - { slug: base, name: Base, category: platform, status: idea, summary: B., repo: org/app, modules: [auth, ghost] }",
				"  - { slug: crm, name: CRM, category: platform, status: idea, summary: C., repo: org/app, modules: [auth] }",
				"",
			].join("\n"),
		);
		writeGenerated(root);
		expect(errorsOf(root, "catalog")).toEqual([
			"20-product/catalog.yaml: module auth belongs to both base and crm",
			"_generated/app/modules.json: missing, export the modules of org/app",
		]);
		writeFile(root, "_generated/app/modules.json", '{ "modules": ["auth", "billing"] }');
		expect(errorsOf(root, "catalog")).toEqual([
			"20-product/catalog.yaml: module auth belongs to both base and crm",
			"20-product/catalog.yaml: base claims ghost, which org/app does not have",
			"20-product/catalog.yaml: no product claims the module billing of org/app",
		]);
		writeFile(root, "_generated/app/modules.json", '{ "list": [] }');
		expect(errorsOf(root, "catalog")).toContain(
			'_generated/app/modules.json: expected { "modules": ["id", ...] }',
		);
	});

	it("requires the repo of a product that declares modules", () => {
		const root = brain();
		writeFile(
			root,
			"20-product/catalog.yaml",
			"categories: [{ slug: p, name: P }]\nproducts:\n  - { slug: a, name: A, category: p, status: idea, summary: A., modules: [x] }\n",
		);
		expect(errorsOf(root, "catalog")[0]).toContain("repo");
	});

	it("warns when generated files fall behind", () => {
		const root = brain();
		writeFile(root, "00-company/mission.md", buildDoc());
		expect(errorsOf(root, "generated")).toEqual(["llms.txt: out of date, run pnpm generate"]);
	});

	it("stops at the configuration when it is invalid", () => {
		const root = brain();
		writeFile(root, "brain.config.yaml", "schema_version: 2\n");
		const results = runChecks(root);
		expect(results).toHaveLength(1);
		expect(results[0]?.name).toBe("config");
	});
});
