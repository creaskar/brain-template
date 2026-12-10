import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	buildTemplateFiles,
	hashFile,
	listTemplateFileErrors,
	TEMPLATE_FILES,
} from "../template/scripts/lib/template-files.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";
// The fixtures leave no `.copier-answers.yml`; the tests that need a brain still following the
// template write one.

const TEMPLATE = join(import.meta.dirname, "..", "template");
const roots: string[] = [];

function brain(): string {
	const root = createBrain();
	roots.push(root);
	return root;
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

describe("template files", () => {
	it("keeps the record of the template up to date (run pnpm template-files)", () => {
		const recorded = readFileSync(join(TEMPLATE, TEMPLATE_FILES), "utf8").replaceAll("\r\n", "\n");
		expect(recorded).toBe(buildTemplateFiles(TEMPLATE));
	});

	it("accepts a brain with the files its version delivered", () => {
		expect(listTemplateFileErrors(brain())).toEqual([]);
	});

	it("accepts the same file checked out with Windows line endings", () => {
		const root = brain();
		const config = readFileSync(join(root, "tsconfig.json"), "utf8");
		writeFile(root, "tsconfig.json", config.replaceAll("\n", "\r\n"));
		expect(listTemplateFileErrors(root)).toEqual([]);
	});

	it("flags an edited file, a missing one and one the template did not deliver", () => {
		const root = brain();
		writeFile(root, "scripts/check.ts", "// edited here\n");
		rmSync(join(root, "tsconfig.json"));
		writeFile(root, "scripts/own.ts", "export {};\n");
		const errors = listTemplateFileErrors(root);
		expect(errors).toEqual([
			expect.stringMatching(/^scripts\/check\.ts: differs/),
			expect.stringMatching(/^tsconfig\.json: missing/),
			expect.stringMatching(/^scripts\/own\.ts: not from the template/),
		]);
	});

	it("asks for the record when a brain still follows the template", () => {
		const root = brain();
		writeFile(root, ".copier-answers.yml", "_commit: v1.0.0\n");
		rmSync(join(root, TEMPLATE_FILES));
		expect(listTemplateFileErrors(root)).toEqual([expect.stringContaining("copier update")]);
	});

	it("leaves alone a brain that removed both records to leave the template", () => {
		const root = brain();
		rmSync(join(root, TEMPLATE_FILES));
		writeFile(root, "scripts/check.ts", "// its own now\n");
		expect(listTemplateFileErrors(root)).toEqual([]);
	});
});

/** A brain with a page another template delivered, and that template's record of it. */
function brainWithTeamTemplate(files: Record<string, string> = {}): string {
	const root = brain();
	writeFile(root, "50-operations/team.md", "# Team\n");
	const hashes = { "50-operations/team.md": hashFile(join(root, "50-operations/team.md")) };
	writeFile(
		root,
		".template-files.team.json",
		JSON.stringify({ files: { ...hashes, ...files } }, null, "\t"),
	);
	return root;
}

/** A brain where the template of `key` delivered `paths`, each with its record entry. */
function brainWithSlots(key: string, paths: string[]): string {
	const root = brain();
	for (const rel of paths) writeFile(root, rel, "# delivered\n");
	const files = Object.fromEntries(paths.map((rel) => [rel, hashFile(join(root, rel))]));
	writeFile(root, `.template-files.${key}.json`, JSON.stringify({ files }));
	return root;
}

describe("records of other templates", () => {
	it("accepts a second record that claims files no other record does", () => {
		expect(listTemplateFileErrors(brainWithTeamTemplate())).toEqual([]);
	});

	it("flags a file of another template edited in the brain, as with its own", () => {
		const root = brainWithTeamTemplate();
		writeFile(root, "50-operations/team.md", "# Team, edited here\n");
		expect(listTemplateFileErrors(root)).toEqual([
			expect.stringMatching(
				/^50-operations\/team\.md: differs .* the template that delivers \.template-files\.team\.json/,
			),
		]);
	});

	it("flags a file two records claim", () => {
		const root = brainWithTeamTemplate();
		const page = { "50-operations/team.md": hashFile(join(root, "50-operations/team.md")) };
		writeFile(root, ".template-files.sales.json", JSON.stringify({ files: page }));
		expect(listTemplateFileErrors(root)).toEqual([
			"50-operations/team.md: in both .template-files.sales.json and .template-files.team.json; one template manages each file",
		]);
	});

	it("flags another template delivering into the folders only brain-template manages", () => {
		const root = brain();
		const check = { "scripts/check.ts": hashFile(join(root, "scripts/check.ts")) };
		writeFile(root, ".template-files.team.json", JSON.stringify({ files: check }));
		expect(listTemplateFileErrors(root)).toEqual([
			"scripts/check.ts: .template-files.team.json delivers a file only brain-template manages; its own go in scripts/team/ and .github/workflows/team.yml or team-*.yml",
			"scripts/check.ts: in both .template-files.json and .template-files.team.json; one template manages each file",
		]);
	});

	it("accepts another template's scripts in scripts/<key>/ and its workflows named after it", () => {
		const root = brainWithSlots("team", [
			"scripts/team/settings.ts",
			".github/workflows/team.yml",
			".github/workflows/team-nightly.yml",
		]);
		expect(listTemplateFileErrors(root)).toEqual([]);
	});

	it("flags another template's file outside its slots: a loose script, a schema, a workflow of another name", () => {
		const root = brainWithSlots("team", [
			"scripts/team-settings.ts",
			"schemas/team.schema.json",
			".github/workflows/teams.yml",
		]);
		const slots = "its own go in scripts/team/ and .github/workflows/team.yml or team-*.yml";
		expect(listTemplateFileErrors(root)).toEqual([
			`scripts/team-settings.ts: .template-files.team.json delivers a file only brain-template manages; ${slots}`,
			`schemas/team.schema.json: .template-files.team.json delivers a file only brain-template manages; ${slots}`,
			`.github/workflows/teams.yml: .template-files.team.json delivers a file only brain-template manages; ${slots}`,
		]);
	});

	it("refuses a key whose workflows would be named like brain-template's", () => {
		const root = brainWithSlots("check", [".github/workflows/check-nightly.yml"]);
		expect(listTemplateFileErrors(root)).toEqual([
			'.template-files.check.json: the key "check" takes .github/workflows/check.yml, which brain-template delivers; the template needs another key',
		]);
	});

	it("refuses a key whose scripts folder is brain-template's, and does not excuse its files", () => {
		const root = brainWithSlots("lib", ["scripts/lib/extra.ts"]);
		expect(listTemplateFileErrors(root)).toEqual([
			expect.stringMatching(/^scripts\/lib\/extra\.ts: not from the template/),
			expect.stringMatching(
				/^\.template-files\.lib\.json: the key "lib" takes scripts\/lib\/.+, which brain-template delivers/,
			),
		]);
	});

	it("still flags a script of the brain's own in another template's folder", () => {
		const root = brainWithSlots("team", ["scripts/team/settings.ts"]);
		writeFile(root, "scripts/team/own.ts", "export {};\n");
		expect(listTemplateFileErrors(root)).toEqual([
			expect.stringMatching(/^scripts\/team\/own\.ts: not from the template/),
		]);
	});

	it("rejects a record whose template name is not a plain name", () => {
		const root = brain();
		writeFile(root, ".template-files.Team.json", JSON.stringify({ files: {} }));
		expect(listTemplateFileErrors(root)).toEqual([
			expect.stringMatching(/^\.template-files\.Team\.json: the template's name must match/),
		]);
	});
});
