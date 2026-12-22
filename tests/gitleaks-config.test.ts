import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const config = readFileSync(join(root, ".gitleaks.toml"), "utf8");

/** The literal strings of a TOML array (`key = ['''…''']`), in order. */
function readLiterals(key: string): RegExp[] {
	const line = config.split("\n").find((entry) => entry.startsWith(`${key} = `)) ?? "";
	return [...line.matchAll(/'''(.+?)'''/g)].map((match) => new RegExp(match[1] ?? ""));
}

const paths = readLiterals("paths");
const secrets = readLiterals("regexes");

describe(".gitleaks.toml", () => {
	it("is the same file in this repository and in the brain the template delivers", () => {
		expect(readFileSync(join(root, "template/.gitleaks.toml"), "utf8")).toBe(config);
	});

	it("keeps gitleaks' default rules and forgives only when the path and the value both match", () => {
		expect(config).toContain("useDefault = true");
		expect(config).toContain('condition = "AND"');
		expect(config).toContain('regexTarget = "secret"');
		expect(paths).toHaveLength(1);
		expect(secrets).toHaveLength(1);
	});

	it("forgives only the template's record of files", () => {
		const [path] = paths;
		for (const file of [
			".template-files.json",
			".template-files.office.json",
			"template/.template-files.json",
		]) {
			expect(path?.test(file), file).toBe(true);
		}
		for (const file of ["settings.json", ".template-files.json.bak", "template-files.json"]) {
			expect(path?.test(file), file).toBe(false);
		}
	});

	it("forgives only a value that is exactly a SHA-256", () => {
		const [secret] = secrets;
		const hash = "d679cc807a910093ae10d2d233a136e39da3e0ed682f8bdef31eeeec43225cdb";
		expect(secret?.test(hash)).toBe(true);
		for (const value of [
			hash.slice(1),
			`${hash}0`,
			hash.toUpperCase(),
			"Zq8vN2xLr5TfW3mK9pYc7HbD",
		]) {
			expect(secret?.test(value), value).toBe(false);
		}
	});
});
