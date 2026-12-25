import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// pnpm waits 24 hours before installing a new version even without this setting, but then it is not
// strict: only the value written in `pnpm-workspace.yaml` fails an install whose lockfile brings a
// younger version (https://pnpm.io/settings).

const ROOT = join(import.meta.dirname, "..");
const ONE_DAY_IN_MINUTES = 1440;

function readMinimumReleaseAge(file: string): unknown {
	const parsed = parse(readFileSync(join(ROOT, file), "utf8")) as { minimumReleaseAge?: unknown };
	return parsed.minimumReleaseAge;
}

describe("the wait before installing a new version", () => {
	it.each(["pnpm-workspace.yaml", "template/pnpm-workspace.yaml"])("is written in %s", (file) => {
		expect(readMinimumReleaseAge(file)).toBe(ONE_DAY_IN_MINUTES);
	});
});
