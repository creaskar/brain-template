import { type Dirent, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse } from "yaml";
import { listSchemaErrors } from "./schemas.ts";

export const CONTRACTS_FILE = "contracts.yaml";
const GENERATED_DIR = "_generated";
// Files of `_generated/` that belong to no repository: its own description.
const GENERATED_OWN_FILES = new Set(["README.md"]);

export interface Contracts {
	reads: { path: string; schema?: string; readers: string[]; purpose: string }[];
	writes: { folder: string; writer: string; files: string[] }[];
}

function readJson(path: string): unknown {
	return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/** The errors of one file another repository reads: it exists, and matches its schema. */
function listReadErrors(root: string, read: Contracts["reads"][number]): string[] {
	const file = join(root, read.path);
	if (!existsSync(file)) return [`${CONTRACTS_FILE}: ${read.path} does not exist`];
	if (!read.schema) return [];
	const schemaFile = join(root, read.schema);
	if (!existsSync(schemaFile)) return [`${CONTRACTS_FILE}: schema ${read.schema} does not exist`];
	const validate = new Ajv2020({ allErrors: true }).compile(readJson(schemaFile) as object);
	if (validate(readJson(file))) return [];
	return (validate.errors ?? []).map(
		(error) =>
			`${read.path}${error.instancePath} ${error.message ?? "is invalid"} (${read.schema})`,
	);
}

/** The errors of one entry of `_generated/`: a loose file, or a folder no repository declares. */
function listGeneratedEntryErrors(
	root: string,
	entry: Dirent,
	declared: ReadonlyMap<string, ReadonlySet<string>>,
): string[] {
	if (!entry.isDirectory()) {
		if (GENERATED_OWN_FILES.has(entry.name)) return [];
		return [`${GENERATED_DIR}/${entry.name}: not declared in ${CONTRACTS_FILE} (writes)`];
	}
	const folder = `${GENERATED_DIR}/${entry.name}`;
	const files = declared.get(folder);
	if (!files) return [`${folder}/: no repository declares it in ${CONTRACTS_FILE} (writes)`];
	return readdirSync(join(root, folder))
		.filter((file) => !files.has(file))
		.map((file) => `${folder}/${file}: not declared in ${CONTRACTS_FILE}`);
}

/** Every file in `_generated/` is declared by the repository that writes it, and nothing is missing. */
function listWriteErrors(root: string, writes: Contracts["writes"]): string[] {
	const declared = new Map(writes.map((write) => [write.folder, new Set(write.files)]));
	const generatedRoot = join(root, GENERATED_DIR);
	const onDisk = existsSync(generatedRoot)
		? readdirSync(generatedRoot, { withFileTypes: true })
		: [];
	const unwritten = writes.flatMap((write) =>
		write.files
			.filter((file) => !existsSync(join(root, write.folder, file)))
			.map(
				(file) => `${CONTRACTS_FILE}: ${write.folder}/${file} is declared but was never written`,
			),
	);
	return [
		...onDisk.flatMap((entry) => listGeneratedEntryErrors(root, entry, declared)),
		...unwritten,
	];
}

/**
 * What other repositories read from the brain and write into it, against `contracts.yaml`. A brain
 * without the file has no contracts: nothing reads it and nothing may write `_generated/`.
 */
export function listContractErrors(root: string): string[] {
	const file = join(root, CONTRACTS_FILE);
	const contracts: Contracts = existsSync(file)
		? (parse(readFileSync(file, "utf8")) as Contracts)
		: { reads: [], writes: [] };
	const schemaErrors = listSchemaErrors(root, "contracts", contracts);
	if (schemaErrors.length > 0) return schemaErrors.map((error) => `${CONTRACTS_FILE}: ${error}`);
	return [
		...contracts.reads.flatMap((read) => listReadErrors(root, read)),
		...listWriteErrors(root, contracts.writes),
	];
}
