// The open template carries no agent office and nothing of its publisher's own business: both live
// in the publisher's private repositories, and a brain created from here must not inherit them. This
// is the check that keeps them out, run on every file the repository tracks.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export type OpenCorePart = "office" | "business";

interface ForbiddenTerm {
	part: OpenCorePart;
	pattern: RegExp;
	what: string;
}

/**
 * The one list of what may not appear. `office`: the agent office, its settings and its duties.
 * `business`: the publisher's products other than this template, its private repositories and its
 * issue numbers. The publisher's name, its logo and this repository's own address are not here: they
 * sign the template, as its README and NOTICE say.
 */
export const FORBIDDEN_TERMS: readonly ForbiddenTerm[] = [
	{ part: "office", pattern: /agent[ _-]office/i, what: "the agent office" },
	{ part: "office", pattern: /^office:/m, what: "the office block of brain.config.yaml" },
	{ part: "office", pattern: /\boffice\.json\b/, what: "the office's settings file" },
	{
		part: "office",
		pattern:
			/\b(reviews_(code|interface|design|security|data|production)|receives_approvals|talks_to_director)\b/,
		what: "an office duty",
	},
	{
		part: "business",
		pattern: /\bCreaskar (Cloud|Studio|Core|CLI|Office)\b/i,
		what: "a product of the publisher",
	},
	{
		part: "business",
		pattern: /\bcreaskar\/(core|office|brain)\b(?!-template)/i,
		what: "a private repository of the publisher",
	},
	{ part: "business", pattern: /\b(Core|Office) #\d+/, what: "an issue of the publisher" },
];

/**
 * Files allowed to name a part, each with its reason. One file and one part at a time: an exception
 * for a whole folder or for every part would hide what it was not written for.
 */
export const OPEN_CORE_EXCEPTIONS: Readonly<
	Record<string, { parts: OpenCorePart[]; reason: string }>
> = {
	"CHANGELOG.md": {
		parts: ["office"],
		reason: "the 2.0.0 entry says the agent office left and how a brain that had it updates",
	},
	"scripts/lib/open-core.ts": { parts: ["office", "business"], reason: "the list itself" },
	"tests/open-core.test.ts": {
		parts: ["office", "business"],
		reason: "one case for each term the list rejects",
	},
};

/**
 * Each forbidden term found in `text`, as `<file>:<line>: «<word>» <what>`, outside the file's
 * exceptions.
 */
export function listForbiddenTerms(file: string, text: string): string[] {
	const allowed = OPEN_CORE_EXCEPTIONS[file]?.parts ?? [];
	const lines = text.split("\n");
	return FORBIDDEN_TERMS.filter((term) => !allowed.includes(term.part)).flatMap((term) =>
		lines.flatMap((line, index) => {
			// `^office:` is a line-anchored pattern: tested line by line, it still means a YAML key.
			const word = term.pattern.exec(line)?.[0];
			return word === undefined
				? []
				: [`${file}:${index + 1}: «${word}» ${term.what} (${term.part})`];
		}),
	);
}

/**
 * Each forbidden term in the file's own path, as `<file> (its name): «<word>» <what>`. A name
 * writes its spaces as `-` or `_`, so they are read as spaces: `creaskar-core.md` names a product.
 */
export function listForbiddenTermsInPath(file: string): string[] {
	const allowed = OPEN_CORE_EXCEPTIONS[file]?.parts ?? [];
	const name = file.replaceAll(/[-_]/g, " ");
	return FORBIDDEN_TERMS.filter((term) => !allowed.includes(term.part)).flatMap((term) => {
		const word = term.pattern.exec(name)?.[0];
		return word === undefined ? [] : [`${file} (its name): «${word}» ${term.what} (${term.part})`];
	});
}

/** Every forbidden term in the files git tracks under `root`. */
export function listOpenCoreViolations(root: string): string[] {
	const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
		.split("\0")
		.filter((file) => file !== "");
	return files.flatMap((file) => [
		...listForbiddenTermsInPath(file),
		...listForbiddenTerms(file, readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n")),
	]);
}
