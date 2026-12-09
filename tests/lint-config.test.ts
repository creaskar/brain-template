import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// This repository and every brain lint their scripts with one ESLint config, written twice: in the
// root for brain-template's own scripts and tests, and in `template/` for what a brain receives.
// A rule changed in one place and not in the other would lint the two differently.

const ROOT = join(import.meta.dirname, "..");
const CONFIG = "eslint.config.mjs";

function readConfig(folder: string): string {
	return readFileSync(join(ROOT, folder, CONFIG), "utf8").replaceAll("\r\n", "\n");
}

describe("lint config", () => {
	it("is the same in the root and in what a brain receives", () => {
		expect(readConfig("template")).toBe(readConfig("."));
	});
});
