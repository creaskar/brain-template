// What git knows of an import, for `pnpm check:import`. It reads the objects themselves and not a
// comparison: a merge shows none of what it changed by default, and a comparison can go through a
// program or a conversion that each person sets up.
import { isUtf8 } from "node:buffer";
import { spawnSync } from "node:child_process";

/** Something written since a commit, or prepared to be committed. */
export interface WrittenText {
	/** Its id in git. */
	oid: string;
	/** What it is, for a message. */
	kind: "file" | "file name" | "message";
	text: string;
}

/** Something could not be read, so nothing is proved. Its message quotes nothing of the brain. */
export class UnreadableError extends Error {}

export type GitReader = (args: readonly string[], input?: string) => Buffer;

const MOST_BYTES = 1024 ** 3;

/** Git without what each person sets up in its environment, and with nothing of what it printed. */
export function createGitReader(root: string): GitReader {
	const inherited = Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name));
	const env = { ...Object.fromEntries(inherited), GIT_NO_REPLACE_OBJECTS: "1" };
	return (args, input) => {
		const run = spawnSync("git", ["-C", root, "-c", "core.fsmonitor=false", ...args], {
			env,
			input: input ?? "",
			maxBuffer: MOST_BYTES,
			windowsHide: true,
		});
		// A folder that it cannot open is only a warning for `ls-files`, which goes on without it.
		const isPartial = () => args[0] === "ls-files" && run.stderr.length > 0;
		if (run.error || run.status !== 0 || isPartial()) {
			throw new UnreadableError(`\`git ${args[0] ?? ""}\` failed`);
		}
		return run.stdout;
	};
}

function splitNul(output: Buffer): string[] {
	return output.toString("utf8").split("\0").filter(Boolean);
}

function canRun(git: GitReader, args: readonly string[]): boolean {
	try {
		git(args);
		return true;
	} catch {
		return false;
	}
}

/** Why the import cannot be compared with this commit, or `null` if it can. */
export function findBaseError(git: GitReader, base: string): string | null {
	if (git(["rev-parse", "--is-shallow-repository"]).toString().trim() !== "false") {
		return "this copy does not have the whole history: run `git fetch --unshallow` first";
	}
	if (!canRun(git, ["cat-file", "-e", `${base}^{commit}`])) {
		return "`base` is not a commit of this brain";
	}
	if (!canRun(git, ["merge-base", "--is-ancestor", base, "HEAD"])) {
		return "`base` is not a commit before this one";
	}
	return null;
}

/** Its short id, its day and its title. */
export function describeCommit(git: GitReader, commit: string): string {
	return git([
		"show",
		"--no-patch",
		"--no-show-signature",
		"--date=short",
		"--format=%h, %cd, %s",
		commit,
	])
		.toString("utf8")
		.trim();
}

/** Every file that would enter the brain with a commit of all. Only the brain says what git ignores. */
export function listFiles(git: GitReader): string[] {
	return splitNul(
		git(["ls-files", "-z", "--cached", "--others", "--exclude-per-directory=.gitignore"]),
	);
}

/** Every file that is not as it was in `base`, in the folder or prepared to be committed. */
export function listChangedFiles(git: GitReader, base: string): Set<string> {
	// It shows with «S» or a small letter each file whose changes git was told not to look at.
	if (splitNul(git(["ls-files", "-z", "-v"])).some((line) => /^[Sa-z]/.test(line))) {
		throw new UnreadableError("git was told not to look at the changes of a file");
	}
	const flags = ["-z", "--name-only", "--no-renames", "--no-relative", "--no-ext-diff"];
	const compare = ["diff", ...flags, "--no-textconv", "--ignore-submodules=none"];
	return new Set([
		...splitNul(git([...compare, base, "--"])),
		...splitNul(git([...compare, "--cached", base, "--"])),
		...splitNul(git(["ls-files", "-z", "--others", "--exclude-per-directory=.gitignore"])),
	]);
}

/** A text in UTF-8, in UTF-16 with its mark, or else in the encoding of an old Windows editor. */
export function decodeText(content: Buffer): string {
	if (content[0] === 0xff && content[1] === 0xfe) return content.toString("utf16le");
	if (content[0] === 0xfe && content[1] === 0xff) {
		return new TextDecoder("utf-16be").decode(content);
	}
	return isUtf8(content)
		? content.toString("utf8")
		: new TextDecoder("windows-1252").decode(content);
}

/** The names in a tree: each one goes between its mode and the 20 or 32 bytes of its id. */
function readTreeNames(content: Buffer, idBytes: number): string[] {
	const names: string[] = [];
	let at = 0;
	while (at < content.length) {
		const end = content.indexOf(0, at);
		names.push(decodeText(content.subarray(content.indexOf(0x20, at) + 1, end)));
		at = end + 1 + idBytes;
	}
	return names;
}

function toWrittenTexts(oid: string, type: string, content: Buffer): WrittenText[] {
	if (type === "blob") return [{ oid, kind: "file", text: decodeText(content) }];
	if (type === "tree") {
		return readTreeNames(content, oid.length / 2).map((text) => ({ oid, kind: "file name", text }));
	}
	// The headers of a commit or a tag hold a signature, where a short text can appear by chance.
	const text = decodeText(content);
	return [{ oid, kind: "message", text: text.slice(text.indexOf("\n\n") + 2) }];
}

function readObjects(git: GitReader, oids: readonly string[]): WrittenText[] {
	const output = git(["cat-file", "--batch"], oids.map((oid) => `${oid}\n`).join(""));
	const texts: WrittenText[] = [];
	let at = 0;
	while (at < output.length) {
		const end = output.indexOf(0x0a, at);
		const [oid = "", type = "", size] = output.toString("utf8", at, end).split(" ");
		if (size === undefined) {
			throw new UnreadableError("git does not have everything that was written");
		}
		const start = end + 1;
		at = start + Number(size) + 1;
		texts.push(...toWrittenTexts(oid, type, output.subarray(start, at - 1)));
	}
	return texts;
}

/**
 * All that was written after `base` in any branch or tag, also in a merge and also if it was removed
 * later, and what is prepared to be committed, but for the files in `skipped`.
 */
export function readWrittenTexts(
	git: GitReader,
	base: string,
	skipped: ReadonlySet<string>,
): WrittenText[] {
	const since = git(["rev-list", "--objects", "--no-object-names", "--all", "HEAD", "--not", base]);
	const staged = splitNul(git(["ls-files", "-z", "--stage"])).flatMap((line) => {
		const [mode, oid] = line.split(" ");
		if (skipped.has(line.slice(line.indexOf("\t") + 1))) return [];
		// 160000 is another repository: its commit is not in this one.
		return oid && mode !== "160000" ? [oid] : [];
	});
	const oids = new Set([...since.toString().split("\n").filter(Boolean), ...staged]);
	return readObjects(git, [...oids]);
}

/** The branches and tags, which travel with their name. */
export function listRefNames(git: GitReader): string[] {
	return git(["for-each-ref", "--format=%(refname)"]).toString("utf8").split("\n").filter(Boolean);
}

/** The commit where a text entered, or `null` when it is only prepared to be committed. */
export function findCommit(
	git: GitReader,
	base: string,
	{ oid, kind }: WrittenText,
): string | null {
	const found =
		kind === "message"
			? [oid]
			: git([
					"log",
					"--all",
					"HEAD",
					"--topo-order",
					"-m",
					"-t",
					"--no-show-signature",
					"--format=%H",
					`--find-object=${oid}`,
					"--not",
					base,
					"--",
				])
					.toString()
					.split("\n");
	// The newest goes first, and it may be the one that took the text out.
	return found.findLast(Boolean)?.slice(0, 10) ?? null;
}
