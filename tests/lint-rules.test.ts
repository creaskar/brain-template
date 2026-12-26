import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import exceptionReasonRule from "../lint/exception-reason-rule.mjs";
import ignoredResultRule from "../lint/ignored-result-rule.mjs";
import misleadingSortRule from "../lint/misleading-sort-rule.mjs";
import missingGroupRule from "../lint/missing-group-rule.mjs";
import nameShapeRule from "../lint/name-shape-rule.mjs";
import selectorParameterRule from "../lint/selector-parameter-rule.mjs";
import { KNOWN_MISTAKES } from "../lint/sonar-way.mjs";
import syntaxRule from "../lint/syntax-rule.mjs";

// RuleTester writes its cases with the test runner it finds; vitest's are not global.
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
	languageOptions: { sourceType: "module", parserOptions: { lang: "ts" } },
});

ruleTester.run("repo/name-shape", nameShapeRule, {
	valid: [
		"const brainRoot = 1, MAX_FILES = 2;",
		"function readFile(_unused: string) {}",
		"interface BrainPage { created_at: string }",
		"const { a: pageName } = page;",
	],
	invalid: [
		{ code: "const brain_root = 1;", errors: 1 },
		{ code: "function ReadFile() {}", errors: 1 },
		{ code: "type brainPage = string;", errors: 1 },
		{ code: "function read(File_name: string) {}", errors: 1 },
	],
});

ruleTester.run("repo/no-ignored-result", ignoredResultRule, {
	valid: [
		"const clean = name.trim();",
		"list.push(1);",
		"router.replace(href, { scroll: false });",
	],
	invalid: [
		{ code: "name.trim();", errors: 1 },
		{ code: 'name.replace(/-/g, " ");', errors: 1 },
		{ code: "list.find((item) => item.open);", errors: 1 },
		{ code: "list.map((item) => write(item));", errors: 1 },
	],
});

ruleTester.run("repo/no-misleading-sort", misleadingSortRule, {
	valid: ["list.sort();", "const sorted = [...list].sort();", "const sorted = list.toSorted();"],
	invalid: [{ code: "const sorted = list.sort();", errors: 1 }],
});

ruleTester.run("repo/no-missing-group", missingGroupRule, {
	valid: ['text.replace(/(a)/, "$1");', 'text.replace(/a/, "$$2");'],
	invalid: [{ code: 'text.replace(/(a)/, "$2");', errors: 1 }],
});

ruleTester.run("repo/no-selector-parameter", selectorParameterRule, {
	valid: ["function save(isDraft: boolean) { log(isDraft); if (isDraft) keep(); }"],
	invalid: [
		{
			code: "function save(isDraft: boolean) { if (isDraft) { keep(); } else { send(); } }",
			errors: 1,
		},
	],
});

ruleTester.run("repo/require-exception-reason", exceptionReasonRule, {
	valid: [
		"// oxlint-disable-next-line no-var -- the page reads it as a global\nvar a = 1;",
		"// An `oxlint-disable` needs its reason.",
	],
	invalid: [
		{ code: "// oxlint-disable-next-line no-var\nvar a = 1;", errors: 1 },
		{ code: "/* oxlint-disable no-var -- */\nvar a = 1;", errors: 1 },
	],
});

const options = KNOWN_MISTAKES;

ruleTester.run("repo/no-known-mistake", syntaxRule, {
	valid: [
		{ code: "let name; let other = null;", options },
		{ code: 'import path, { join } from "node:path";', options },
		{ code: "text.indexOf(a) > -1;", options },
		{ code: "list.reduce(add, 0);", options },
		{ code: "await expect(async () => load()).rejects.toThrow();", options },
	],
	invalid: [
		{ code: 'import "core-js/stable";', options, errors: 1 },
		{ code: 'import { default as path } from "node:path";', options, errors: 1 },
		{ code: "let name = undefined;", options, errors: 1 },
		{ code: "text.indexOf(a) > 0;", options, errors: 1 },
		{ code: "list.reduce(add);", options, errors: 1 },
		{ code: "expect(async () => load()).toThrow();", options, errors: 1 },
	],
});
