import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
	buildTemplateFiles,
	listTemplateFileErrors,
	TEMPLATE_FILES,
} from "../template/scripts/lib/template-files.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";
// The fixtures leave no `.copier-answers.yml`; the tests that need a brain still following the
// template write one.

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "..", "template");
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
