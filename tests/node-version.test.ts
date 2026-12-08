import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A template others install asks for a minimum Node, not one exact version, and its CI tests that
// minimum and today's LTS (`40-engineering/repositories.md` of the brain). The minimum is written
// in `template/package.json`, what each brain receives; the CI reads it from there, and this
// repository's own `package.json` asks for the same one.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readEnginesNode(file: string): unknown {
	const parsed = JSON.parse(readFileSync(join(ROOT, file), "utf8")) as {
		engines?: { node?: unknown };
	};
	return parsed.engines?.node;
}

describe("the Node version", () => {
	it("is a minimum in what a brain receives", () => {
		expect(readEnginesNode("template/package.json")).toMatch(/^>=\d+$/);
	});

	it("is the same minimum in this repository", () => {
		expect(readEnginesNode("package.json")).toBe(readEnginesNode("template/package.json"));
	});
});
