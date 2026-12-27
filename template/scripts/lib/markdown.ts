import { parse } from "yaml";

export interface MarkdownParts {
	/** `null` when the file does not open with `---`. */
	frontmatter: unknown;
	body: string;
}

/** Splits a document into its YAML frontmatter and its body. Throws on invalid YAML. */
export function splitFrontmatter(source: string): MarkdownParts {
	const text = source.replaceAll("\r\n", "\n");
	const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
	if (!match) return { frontmatter: null, body: text };
	return { frontmatter: parse(match[1] ?? "") ?? {}, body: text.slice(match[0].length) };
}

/** A text as it goes inside a cell of a table. */
export function escapeCell(text: string): string {
	return text.replaceAll("|", String.raw`\|`).replaceAll("\n", " ");
}

/** The first line of the body that is not empty: where the language selector goes. */
export function findFirstLine(body: string): string | null {
	return body.split("\n").find((line) => line.trim() !== "") ?? null;
}

export interface MarkdownLink {
	target: string;
	line: number;
}

const LINK_RE = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const ATTRIBUTE_RE = /\b(?:href|src|srcset)="([^"]+)"/g;

/**
 * Links and image sources of a Markdown file, outside code blocks. Includes HTML attributes,
 * because a README that switches its logo by theme does it with `<picture>`.
 */
export function extractLinks(source: string): MarkdownLink[] {
	const links: MarkdownLink[] = [];
	let fence: string | null = null;
	source
		.replaceAll("\r\n", "\n")
		.split("\n")
		.forEach((text, index) => {
			const marker = /^\s*(`{3,}|~{3,})/.exec(text)?.[1];
			if (marker) {
				if (fence === null) fence = marker;
				else if (marker.startsWith(fence)) fence = null;
				return;
			}
			if (fence !== null) return;
			// Inline code is not a link either: `[x](y)` between backticks is an example.
			const visible = text.replaceAll(/`[^`]*`/g, "");
			for (const re of [LINK_RE, ATTRIBUTE_RE]) {
				for (const found of visible.matchAll(re)) {
					if (found[1]) links.push({ target: found[1], line: index + 1 });
				}
			}
		});
	return links;
}

/** Whether a link points to a file of this repository: not a URL, an anchor or an absolute path. */
export function isLocalLink(target: string): boolean {
	return !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(target);
}
