import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { getPrimaryLanguage, type BrainConfig } from "./config.ts";

export interface BrainDoc {
	/** Path from the brain root, with `/`. */
	rel: string;
	/** The document path in the primary language: shared by a document and its translations. */
	pairKey: string;
	language: string;
	/** Inside a content folder and not its README: it has frontmatter. */
	isContent: boolean;
	/** It is written in every language of the brain. */
	isTranslated: boolean;
	source: string;
}

const SKIPPED_DIRS = new Set([".git", "node_modules"]);

// What is not translated: instructions for agents, raw material and what automation writes.
const UNTRANSLATED_FILES = new Set(["AGENTS.md", "CLAUDE.md"]);
const UNTRANSLATED_DIRS = ["inbox/", "_generated/", ".claude/", ".github/"];

function walkMarkdown(root: string, dir: string, out: string[]): void {
	for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
		const rel = dir ? `${dir}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			if (!SKIPPED_DIRS.has(entry.name)) walkMarkdown(root, rel, out);
		} else if (entry.isFile() && entry.name.endsWith(".md")) {
			out.push(rel);
		}
	}
}

/** The language of a file name and the path of its primary-language version. */
function parseLanguage(rel: string, config: BrainConfig): { language: string; pairKey: string } {
	const suffix = /\.([a-z]{2})\.md$/.exec(rel)?.[1];
	if (suffix && config.languages.slice(1).includes(suffix)) {
		return { language: suffix, pairKey: rel.replace(`.${suffix}.md`, ".md") };
	}
	return { language: getPrimaryLanguage(config), pairKey: rel };
}

// The README of those folders is translated: it is their door for a person, and the root README
// links to it in each language.
const FOLDER_README = /^README(\.[a-z]{2})?\.md$/;

export function isTranslatedPath(rel: string): boolean {
	if (UNTRANSLATED_FILES.has(rel)) return false;
	const dir = UNTRANSLATED_DIRS.find((prefix) => rel.startsWith(prefix));
	return dir === undefined || FOLDER_README.test(rel.slice(dir.length));
}

/** Every Markdown file of the brain, sorted by path. */
export function readBrainDocs(root: string, config: BrainConfig): BrainDoc[] {
	const files: string[] = [];
	walkMarkdown(root, "", files);
	return files.toSorted().map((rel) => {
		const { language, pairKey } = parseLanguage(rel, config);
		const folder = rel.split("/")[0] ?? "";
		const isReadme = posix.basename(pairKey) === "README.md";
		return {
			rel,
			pairKey,
			language,
			isContent: rel.includes("/") && folder in config.folders && !isReadme,
			isTranslated: isTranslatedPath(rel),
			source: readFileSync(join(root, rel), "utf8"),
		};
	});
}

/** The path of a primary-language document in another language. */
export function toLanguagePath(pairKey: string, language: string, config: BrainConfig): string {
	if (language === getPrimaryLanguage(config)) return pairKey;
	return pairKey.replace(/\.md$/, `.${language}.md`);
}

const LANGUAGE_NAMES: Record<string, string> = {
	de: "Deutsch",
	en: "English",
	es: "Español",
	fr: "Français",
	it: "Italiano",
	pt: "Português",
};

/**
 * Line 1 of a translated document: every language, the current one in bold and the others as
 * links. Each language is named in itself, so a reader finds theirs:
 * `**English** | [Español](README.es.md)`.
 */
export function buildLanguageSelector(
	pairKey: string,
	language: string,
	config: BrainConfig,
): string {
	return config.languages
		.map((other) => {
			const name = LANGUAGE_NAMES[other] ?? other;
			if (other === language) return `**${name}**`;
			return `[${name}](${posix.basename(toLanguagePath(pairKey, other, config))})`;
		})
		.join(" | ");
}
