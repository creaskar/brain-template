import { execFileSync, spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stringify } from "yaml";
import { runImportCheck } from "../template/scripts/lib/import-check.ts";
import { includesText } from "../template/scripts/lib/import-text.ts";
import { hashFile } from "../template/scripts/lib/template-files.ts";
import {
	buildDoc,
	buildImportItems,
	createBrain,
	IMPORT_OTHER_CLIENT,
	IMPORT_PAGE,
	IMPORT_SECRET,
	removeBrain,
	writeFile,
} from "./fixtures.ts";

// Each test runs git dozens of times, which a busy computer does slowly.
vi.setConfig({ testTimeout: 30_000 });

/** The brain with its import done and nothing wrong: each test spoils a copy. */
let imported: string;
let root: string;
let base: string;

function git(...args: string[]): string {
	const identity = ["-c", "user.name=Example", "-c", "user.email=example@example.com"];
	return execFileSync("git", ["-C", root, ...identity, ...args], {
		encoding: "utf8",
		// Whoever runs the tests may sign every commit and tag.
		env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
		stdio: ["ignore", "pipe", "ignore"],
	}).trim();
}

function commitAll(title = "docs: orders"): string {
	git("add", "--all");
	git("commit", "-q", "-m", title);
	return git("rev-parse", "--short=10", "HEAD");
}

function writeList(list: Record<string, unknown> = {}): void {
	const approved = { owner_approved_by: "director", approved_by: "owner" };
	const fields = { base, ...approved, items: buildImportItems(), ...list };
	writeFile(root, "inbox/import.yaml", stringify(fields));
}

function append(rel: string, text: string): void {
	appendFileSync(join(root, rel), text);
}

function replace(rel: string, from: string, to: string): void {
	const text = readFileSync(join(root, rel), "utf8");
	expect(text).toContain(from);
	writeFileSync(join(root, rel), text.replace(from, to));
}

function listErrors(): string {
	const { errors, notes } = runImportCheck(root);
	const output = [...errors, ...notes].join("\n");
	// Whatever fails, nothing that was left out is ever shown.
	expect(includesText(output, IMPORT_SECRET)).toBe(false);
	expect(includesText(output, IMPORT_OTHER_CLIENT)).toBe(false);
	expect(output).not.toContain("42-percent");
	return errors.join("\n");
}

beforeAll(() => {
	root = createBrain();
	writeFile(root, "inbox/questions.md", "# Questions\n");
	git("init", "-q", "-b", "main");
	commitAll("chore: start");
	base = git("rev-parse", "HEAD");
	writeFile(root, "inbox/notes/how-we-work.md", "Orders close at 16:00.\n");
	const page = buildDoc({ id: "orders" }, "Orders close at 16:00, from 20 loaves.\n");
	writeFile(root, IMPORT_PAGE, page);
	append("inbox/questions.md", "\n- Who approves\n  an order?\n");
	writeList();
	imported = root;
});

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "brain-"));
	cpSync(imported, root, { recursive: true });
});

afterEach(() => {
	removeBrain(root);
});

afterAll(() => {
	removeBrain(imported);
});

describe("an import that matches its list", () => {
	it("passes before and after it is committed, and says what it was compared with", () => {
		expect(listErrors()).toBe("");
		commitAll();
		expect(listErrors()).toBe("");
		const notes = runImportCheck(root).notes.join("\n");
		expect(notes).toContain(base.slice(0, 7));
		expect(notes).toMatch(/\d{4}-\d{2}-\d{2}, chore: start/);
		expect(notes).toContain("1 moved, 1 asked, 1 left out.");
		expect(notes).toContain("a sentence that nobody approved");
		expect(notes).toContain("it has to be the last one before the import");
	});

	it("lets the catalog's page change only with the catalog", () => {
		append("20-product/README.md", "\nx\n");
		expect(listErrors()).toContain("20-product/README.md: it changed");
		append("20-product/catalog.yaml", "# loaves\n");
		const [item] = buildImportItems();
		const loaves = { ...item, id: 4, to: "20-product/catalog.yaml", find: ["loaves"] };
		writeList({ items: [...buildImportItems(), loaves] });
		expect(listErrors()).toBe("");
	});

	it("lets the release notes, the generated index and what the system leaves change", () => {
		append("CHANGELOG.md", "\nx\n");
		append("llms.txt", "\nx\n");
		writeFile(root, "inbox/notes/.DS_Store", "x");
		expect(listErrors()).toBe("");
	});

	it("takes the inbox's README in another language for material unless git keeps it", () => {
		writeFile(root, "inbox/README.es.md", "# Bandeja\n");
		commitAll();
		writeList({ base: git("rev-parse", "HEAD"), items: [buildImportItems()[2]] });
		expect(listErrors()).toBe("inbox/notes/how-we-work.md: no item of the list comes from it");
		append(".gitignore", "inbox/README.fr.md\n");
		writeFile(root, "inbox/README.fr.md", "Orders close at 16:00.\n");
		expect(listErrors()).toContain("inbox/README.fr.md: no item of the list comes from it");
	});

	it("does not show the title of `base` if it holds a text that was left out", () => {
		git("commit", "-q", "--allow-empty", "-m", "docs: cafe-boreal");
		writeList({ base: git("rev-parse", "HEAD") });
		expect(listErrors()).toBe("");
	});

	it("is what the command says, and its exit code", () => {
		const program = join(import.meta.dirname, "../template/scripts/check-import.ts");
		const run = () => spawnSync("node", [program], { cwd: root, encoding: "utf8" });
		expect(run()).toMatchObject({ status: 0 });
		rmSync(join(root, IMPORT_PAGE));
		const { status, stdout } = run();
		expect(status).toBe(1);
		expect(stdout).toContain(`fail  item 1: ${IMPORT_PAGE} does not exist`);
	});
});

describe("what was approved", () => {
	it("fails without a list, and with one that has an error", () => {
		writeList({ approved_by: "" });
		expect(listErrors()).toContain("inbox/import.yaml: `approved_by` is empty");
		rmSync(join(root, "inbox/import.yaml"));
		expect(listErrors()).toContain("inbox/import.yaml does not exist");
	});

	it("fails if a file of the inbox is in no item, in a folder too, or an item names none", () => {
		renameSync(join(root, "inbox/notes"), join(root, "inbox/mail"));
		const errors = listErrors();
		expect(errors).toContain("inbox/mail/how-we-work.md: no item of the list comes from it");
		expect(errors).toContain("item 1: a file of its `from` is not in inbox/");
	});

	it("fails if a page does not say a fact, also when a date holds its figure", () => {
		replace(IMPORT_PAGE, "from 20 loaves", "since 2026");
		expect(listErrors()).toBe(`item 1: ${IMPORT_PAGE} does not say the text 2 of its \`find\``);
	});

	it("does not take the date of a page for a fact", () => {
		const [item] = buildImportItems();
		writeList({ items: [{ ...item, find: ["2026-01-01"] }] });
		expect(listErrors()).toContain("does not say the text 1");
	});

	it("fails if a page is missing, or if a link takes it out of the brain", () => {
		rmSync(join(root, IMPORT_PAGE));
		expect(listErrors()).toContain(`item 1: ${IMPORT_PAGE} does not exist, or it is a link`);
		const outside = mkdtempSync(join(tmpdir(), "outside-"));
		writeFileSync(join(outside, "orders.md"), "Orders close at 16:00, from 20 loaves.\n");
		symlinkSync(outside, join(root, "50-operations/linked"), "junction");
		const [item] = buildImportItems();
		writeList({ items: [{ ...item, to: "50-operations/linked/orders.md" }] });
		expect(listErrors()).toContain(
			"50-operations/linked/orders.md does not exist, or it is a link",
		);
		rmSync(join(root, "50-operations/linked"));
		rmSync(outside, { recursive: true });
	});

	it("fails if `base` moved past the import", () => {
		commitAll();
		writeList({ base: git("rev-parse", "HEAD") });
		expect(listErrors()).toContain(`item 1: ${IMPORT_PAGE} has not changed since \`base\``);
	});

	it("fails if `base` does not exist or is of another branch", () => {
		writeList({ base: "0123456789" });
		expect(listErrors()).toContain("`base` is not a commit of this brain");
		git("switch", "-q", "-c", "side");
		const side = commitAll();
		git("switch", "-q", "main");
		writeList({ base: side });
		expect(listErrors()).toContain("`base` is not a commit before this one");
	});

	it("fails if the copy does not have the whole history", () => {
		writeFile(root, ".git/shallow", `${base}\n`);
		expect(listErrors()).toContain("does not have the whole history");
	});

	it("fails if something changed that no item names: new, edited, removed or renamed", () => {
		writeFile(root, "00-company/extra.md", "# Extra\n");
		append("brain.config.yaml", "\n");
		rmSync(join(root, "knip.jsonc"));
		renameSync(join(root, "lint/syntax-rule.mjs"), join(root, "lint/other-rule.mjs"));
		const errors = listErrors();
		const changed = [
			"00-company/extra.md",
			"brain.config.yaml",
			"knip.jsonc",
			"lint/syntax-rule.mjs",
			"lint/other-rule.mjs",
		];
		for (const rel of changed) expect(errors).toContain(`${rel}: it changed, and no item`);
	});

	it("sees what is prepared to be committed though the folder has it as it was", () => {
		const before = readFileSync(join(root, "brain.config.yaml"), "utf8");
		append("brain.config.yaml", "# x\n");
		git("add", "brain.config.yaml");
		writeFileSync(join(root, "brain.config.yaml"), before);
		expect(listErrors()).toContain("brain.config.yaml: it changed");
	});
});

describe("what was left out", () => {
	it.each([
		["as it is", IMPORT_SECRET],
		["with other capitals", "cafe BOREAL"],
		["cut by a line break", "42\n  percent"],
		["cut by a space that does not break", "42\u{A0}percent"],
		["with a character nobody sees", "42 per\u{200B}cent"],
	])("is found in a page %s", (_, text) => {
		append(IMPORT_PAGE, `\n- ${text}\n`);
		expect(listErrors()).toContain(`item 3: ${IMPORT_PAGE} has a text that was left out`);
	});

	it.each([
		["UTF-16", Buffer.from("\u{FEFF}Café Boreal", "utf16le")],
		["UTF-16 with its bytes the other way", Buffer.from("\u{FEFF}Café Boreal", "utf16le").swap16()],
		["an old Windows editor", Buffer.from("Café Boreal", "latin1")],
		["UTF-16 without its mark", Buffer.from("Café Boreal", "utf16le")],
	])("is found in a page of %s", (_, content) => {
		writeFileSync(join(root, "00-company/x.md"), content);
		expect(listErrors()).toContain("item 3: 00-company/x.md has a text that was left out");
	});

	// Windows asks for a permission to make a link to a file.
	it.skipIf(process.platform === "win32")("is found in where a broken link goes", () => {
		symlinkSync("../cafe-boreal.md", join(root, "00-company/x.md"));
		expect(listErrors()).toContain("item 3: 00-company/x.md has a text that was left out");
	});

	it("is found in the name of a file and of a folder, without showing it", () => {
		writeFile(root, "50-operations/42-percent/page.md", "x\n");
		writeFile(root, "inbox/cafe-boreal.txt", "x\n");
		const errors = listErrors();
		expect(errors).toContain("item 3: a file in 50-operations/ has a text that was left out");
		expect(errors).toContain("a file in 50-operations/: it changed, and no item");
		expect(errors).toContain("a file in inbox/: no item of the list comes from it");
	});

	it("is found in a commit that was undone later, in any branch or tag", () => {
		commitAll();
		append(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`);
		const commit = commitAll();
		replace(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`, "");
		commitAll();
		expect(listErrors()).toContain(`the file of something in the commit ${commit}`);
		git("branch", "side");
		git("reset", "-q", "--hard", "HEAD~2");
		expect(listErrors()).toContain(commit);
		git("tag", "v1", "side");
		git("branch", "-q", "-D", "side");
		expect(listErrors()).toContain(commit);
		git("tag", "-d", "v1");
		expect(listErrors()).toBe("");
	});

	it("is not looked for in the template's own files, unless they or their record changed", () => {
		const program = "scripts/lib/import-figures.ts";
		const leaveMargin = () => {
			const [move, ask, leave] = buildImportItems();
			writeList({ items: [move, ask, { ...leave, never: ["42%"] }] });
		};
		const found = `item 3: ${program} has a text that was left out`;
		expect(readFileSync(join(root, program), "utf8")).toContain("42%");
		leaveMargin();
		expect(listErrors()).toBe("");

		append(".template-files.json", "\n");
		expect(listErrors()).toContain(found);
		git("checkout", "-q", "--", ".template-files.json");
		append(program, "// x\n");
		expect(listErrors()).toContain(found);
		git("add", program);
		writeFileSync(
			join(root, program),
			execFileSync("git", ["-C", root, "show", `HEAD:${program}`]),
		);
		expect(listErrors()).toContain("a file that git has for the next commit has a text");
		// An edit from before the import is no longer what the template delivered.
		append(program, "// x\n");
		commitAll();
		base = git("rev-parse", "HEAD");
		leaveMargin();
		expect(listErrors()).toContain(found);
	});

	it("has no example in the template's texts, which are searched as any page", () => {
		const template = join(import.meta.dirname, "..", "template");
		const texts = readdirSync(template, { recursive: true, encoding: "utf8" }).filter(
			(rel) => /\.(?:md|jinja)$/.test(rel) && !rel.includes("node_modules"),
		);
		expect(texts.length).toBeGreaterThan(10);
		const withFigure = texts.filter((rel) =>
			/\d\s?(?:%|\p{Sc}|EUR|USD)|\p{Sc}\s?\d|\d:\d\d/u.test(
				readFileSync(join(template, rel), "utf8"),
			),
		);
		expect(withFigure).toEqual([]);
	});

	it("is found in a copy of a template's file, and in a page that the record names", () => {
		const [move, ask, leave] = buildImportItems();
		const items = [move, ask, { ...leave, never: ["42%"] }];
		cpSync(join(root, "scripts/lib/import-figures.ts"), join(root, "00-company/copy.ts"));
		writeFile(root, "00-company/x.md", "42%\n");
		const record = join(root, ".template-files.json");
		const { files } = JSON.parse(readFileSync(record, "utf8")) as { files: Record<string, string> };
		files["00-company/x.md"] = hashFile(join(root, "00-company/x.md"));
		writeFileSync(record, JSON.stringify({ files }));
		commitAll();
		writeList({ base: git("rev-parse", "HEAD"), items });
		const errors = listErrors();
		expect(errors).toContain("item 3: 00-company/copy.ts has a text that was left out");
		expect(errors).toContain("item 3: 00-company/x.md has a text that was left out");
	});

	it("is found in what a merge changed by itself", () => {
		commitAll();
		git("switch", "-q", "-c", "side");
		append("inbox/questions.md", "\n- side\n");
		commitAll();
		git("switch", "-q", "main");
		git("merge", "-q", "--no-ff", "--no-commit", "side");
		append(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`);
		const commit = commitAll("docs: join");
		replace(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`, "");
		commitAll();
		expect(listErrors()).toContain(commit);
	});

	it("is found in a file name that is gone, in a message and in the name of a branch", () => {
		writeFile(root, "50-operations/42-percent.md", "x\n");
		commitAll();
		rmSync(join(root, "50-operations/42-percent.md"));
		const commit = commitAll(`docs: ${IMPORT_SECRET}`);
		git("branch", "cafe-boreal");
		const errors = listErrors();
		expect(errors).toContain("the file name of something in the commit");
		expect(errors).toContain(`the message of the commit or tag ${commit}`);
		expect(errors).toContain("the name of a branch or a tag");
	});

	it("is found in a message that is not in UTF-8", () => {
		const message = join(root, ".git/message");
		writeFileSync(message, Buffer.from("docs: Café Boreal\n", "latin1"));
		git("-c", "i18n.commitEncoding=ISO-8859-1", "commit", "-q", "--allow-empty", "-F", message);
		expect(listErrors()).toContain("item 3: the message of the commit or tag");
	});

	it("is found in what is prepared to be committed", () => {
		append(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`);
		git("add", IMPORT_PAGE);
		replace(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`, "");
		expect(listErrors()).toBe(
			"item 3: a file that git has for the next commit has a text that was left out",
		);
	});

	it("does not depend on how each person sets git up", () => {
		mkdirSync(join(root, ".git/info"), { recursive: true });
		writeFileSync(join(root, ".git/info/exclude"), "*.md\n");
		writeFileSync(join(root, ".git/info/attributes"), "*.md diff=hide\n");
		git("config", "diff.hide.textconv", "echo nothing");
		git("config", "diff.external", "echo nothing");
		git("config", "diff.renames", "copies");
		git("config", "color.ui", "always");
		git("config", "log.showSignature", "true");
		writeFile(root, "00-company/extra.md", `${IMPORT_SECRET}\n`);
		const errors = listErrors();
		expect(errors).toContain("00-company/extra.md: it changed");
		expect(errors).toContain("item 3: 00-company/extra.md has a text that was left out");
	});

	it("does not look in another repository that the environment names", () => {
		append(IMPORT_PAGE, `\n- ${IMPORT_SECRET}\n`);
		vi.stubEnv("GIT_DIR", join(imported, ".git"));
		vi.stubEnv("GIT_WORK_TREE", imported);
		expect(listErrors()).toContain(`item 3: ${IMPORT_PAGE} has a text that was left out`);
		vi.stubEnv("GIT_DIR", join(root, "nothing"));
		expect(listErrors()).toContain(`item 3: ${IMPORT_PAGE} has a text that was left out`);
		vi.unstubAllEnvs();
	});
});

describe("when the brain cannot be read whole", () => {
	it.each(["--skip-worktree", "--assume-unchanged"])("fails with a file under %s", (flag) => {
		git("update-index", flag, "brain.config.yaml");
		append("brain.config.yaml", "# x\n");
		expect(listErrors()).toContain("git was told not to look at the changes of a file");
	});

	// Windows takes a permission away in another way, and an administrator reads everything.
	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"fails with a folder that it cannot open",
		() => {
			const closed = join(root, "00-company/closed");
			writeFile(root, "00-company/closed/x.md", "x\n");
			chmodSync(closed, 0o000);
			const errors = listErrors();
			chmodSync(closed, 0o700);
			expect(errors).toContain("nothing is proved: `git ls-files` failed");
		},
	);

	it("fails with another repository inside, and outside git", () => {
		writeFile(root, "00-company/other/x.md", "x\n");
		git("init", "-q", "00-company/other");
		expect(listErrors()).toContain("nothing is proved: the brain has another repository inside");
		rmSync(join(root, ".git"), { recursive: true, force: true });
		expect(listErrors()).toContain("nothing is proved: `git rev-parse` failed");
	});
});
