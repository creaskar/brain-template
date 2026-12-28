import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { listConfigErrors } from "./schemas.ts";

export type Visibility = "public" | "internal" | "confidential";

/** What GitHub shows of the brain repo: the sentence under its name, the website and the topics. */
export interface RepositoryPresentation {
	description: string;
	homepage?: string;
	topics: string[];
}

/** The colors, `#1c2740`, and the logo that a document of the company is made with. */
export interface Brand {
	main: string;
	accent: string;
	/** For the main color as its background: a path of the brain. */
	logo?: string;
}

export interface BrainConfig {
	schema_version: number;
	slug: string;
	name: string;
	description: string;
	/** The first is the main language (`X.md`); the rest, translations (`X.<language>.md`). */
	languages: string[];
	owners: string[];
	repository: RepositoryPresentation;
	brand?: Brand;
	folders: Record<string, { visibility: Visibility }>;
}

export const CONFIG_FILE = "brain.config.yaml";

// From most open to most closed: a document can never be more open than its folder.
const OPENNESS: Record<Visibility, number> = { public: 2, internal: 1, confidential: 0 };

export function isMoreOpen(visibility: Visibility, than: Visibility): boolean {
	return OPENNESS[visibility] > OPENNESS[than];
}

/** Reads `brain.config.yaml` and throws with every schema error when it is not valid. */
export function readBrainConfig(root: string): BrainConfig {
	const data: unknown = parse(readFileSync(join(root, CONFIG_FILE), "utf8"));
	const errors = listConfigErrors(root, data);
	if (errors.length > 0) throw new Error(`${CONFIG_FILE}: ${errors.join("; ")}`);
	return data as BrainConfig;
}

export function getPrimaryLanguage(config: BrainConfig): string {
	const primary = config.languages[0];
	if (!primary) throw new Error(`${CONFIG_FILE}: languages is empty`);
	return primary;
}
