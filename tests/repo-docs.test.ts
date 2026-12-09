import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listWideTables } from "../template/scripts/lib/tables.ts";

// The documents of this repository, not of a brain: the brain has its own `pnpm check`.
const ROOT = path.resolve(import.meta.dirname, "..");

// The repository is written in English only. Agent instructions are the exception: they are the
// maintainer's working layer, in the maintainer's language.
const AGENT_DOCS = new Set(["AGENTS.md", "CLAUDE.md"]);

const rootDocs = readdirSync(ROOT).filter((name) => name.endsWith(".md"));
const englishDocs = rootDocs.filter((name) => !AGENT_DOCS.has(name));

function read(name: string): string {
	return readFileSync(path.join(ROOT, name), "utf8").replaceAll("\r\n", "\n");
}

function stripCode(text: string): string {
	return text.replaceAll(/^```[^\n]*\n[\s\S]*?^```$/gm, "").replaceAll(/`[^`\n]*`/g, "");
}

/** The anchor GitHub gives a heading: lowercase, without punctuation, spaces turned into dashes. */
function toAnchor(heading: string): string {
	return heading
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N}\s-]/gu, "")
		.replaceAll(" ", "-");
}

function listAnchors(text: string): Set<string> {
	const headings = stripCode(text.replaceAll(/`([^`\n]*)`/g, "$1"))
		.split("\n")
		.filter((line) => /^#{1,6} /.test(line))
		.map((line) => line.replace(/^#+ /, ""));
	return new Set(headings.map((heading) => toAnchor(heading)));
}

/** Relative links of a document, from markdown and from HTML, without the external ones. */
function listLocalLinks(text: string): string[] {
	const prose = stripCode(text);
	const markdown = [...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? "");
	const html = [...prose.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1] ?? "");
	return [...markdown, ...html].filter((link) => !/^[a-z]+:/i.test(link));
}

/** Each local link of a document that points to no file, or to a heading that does not exist. */
function listBrokenLinks(name: string): string[] {
	const text = read(name);
	const anchors = listAnchors(text);
	const broken: string[] = [];
	for (const link of listLocalLinks(text)) {
		const [target = "", anchor] = link.split("#");
		if (target === "") {
			if (anchor && !anchors.has(decodeURIComponent(anchor))) broken.push(link);
			continue;
		}
		if (!existsSync(path.join(ROOT, target))) broken.push(link);
		else if (anchor && target.endsWith(".md")) {
			if (!listAnchors(read(target)).has(decodeURIComponent(anchor))) broken.push(link);
		}
	}
	return broken;
}

describe("repository documents", () => {
	it("finds the documents it checks", () => {
		expect(englishDocs).toContain("README.md");
	});

	it("has no translated copies: the repository is written in English only", () => {
		expect(rootDocs.filter((name) => /\.[a-z]{2}\.md$/.test(name))).toEqual([]);
	});

	for (const name of englishDocs) {
		describe(name, () => {
			it("does not open with a language selector", () => {
				expect(read(name).split("\n")[0]).not.toMatch(/\[[^\]]+\]\([^)]+\.[a-z]{2}\.md\)/);
			});

			it("has working links", () => {
				expect(listBrokenLinks(name)).toEqual([]);
			});

			it("keeps its tables readable, like a brain's", () => {
				expect(listWideTables(name, read(name))).toEqual([]);
			});
		});
	}
});
