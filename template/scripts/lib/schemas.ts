import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";

export type SchemaName = "config" | "frontmatter" | "catalog" | "contracts" | "access" | "expenses";

/**
 * Where another template delivers the schema of a top-level block it adds to `brain.config.yaml`:
 * `extensions/<key>.schema.json`. That template manages the folder; this one never writes there.
 */
export const EXTENSIONS_FOLDER = "extensions";

// A key names a file, so it never carries a path.
const EXTENSION_KEY = /^[a-z][a-z0-9_]*$/;

const SCHEMA_SUFFIX = ".schema.json";

// One validator per schema file: compiling is costly, and the check validates hundreds of
// documents against the same one.
const compiled = new Map<string, ValidateFunction>();

function compileFile(file: string): ValidateFunction {
	const cached = compiled.get(file);
	if (cached) return cached;
	const ajv = new Ajv2020({ allErrors: true });
	const validate = ajv.compile(JSON.parse(readFileSync(file, "utf8")) as object);
	compiled.set(file, validate);
	return validate;
}

function toSchemaFile(root: string, name: SchemaName): string {
	return join(root, "schemas", `${name}${SCHEMA_SUFFIX}`);
}

function validateAgainst(file: string, data: unknown, prefix = ""): string[] {
	const validate = compileFile(file);
	if (validate(data)) return [];
	return (validate.errors ?? []).map((error) =>
		`${prefix}${error.instancePath || (prefix ? "" : "/")} ${error.message ?? "is invalid"}`.trim(),
	);
}

/** The errors of `data` against a schema of the brain, one per line; empty when it is valid. */
export function listSchemaErrors(root: string, name: SchemaName, data: unknown): string[] {
	return validateAgainst(toSchemaFile(root, name), data);
}

function isRecord(data: unknown): data is Record<string, unknown> {
	return typeof data === "object" && data !== null && !Array.isArray(data);
}

/** The top-level keys `schemas/config.schema.json` declares: the core of the configuration. */
function readCoreConfigKeys(root: string): Set<string> {
	const schema = JSON.parse(readFileSync(toSchemaFile(root, "config"), "utf8")) as {
		properties?: Record<string, unknown>;
	};
	return new Set(Object.keys(schema.properties ?? {}));
}

function listExtensionSchemaKeys(root: string): string[] {
	const folder = join(root, EXTENSIONS_FOLDER);
	if (!existsSync(folder)) return [];
	return readdirSync(folder)
		.filter((name) => name.endsWith(SCHEMA_SUFFIX))
		.map((name) => name.slice(0, -SCHEMA_SUFFIX.length));
}

/**
 * The errors of `brain.config.yaml`. Its core keys follow `schemas/config.schema.json`, which stays
 * closed. Any other top-level key is a block another template adds, and is valid only against the
 * schema that template delivers in `extensions/<key>.schema.json`; an extension never redefines a
 * core key.
 */
export function listConfigErrors(root: string, data: unknown): string[] {
	if (!isRecord(data)) return listSchemaErrors(root, "config", data);
	const coreKeys = readCoreConfigKeys(root);
	const core = Object.fromEntries(Object.entries(data).filter(([key]) => coreKeys.has(key)));
	const errors = listSchemaErrors(root, "config", core);
	for (const [key, value] of Object.entries(data)) {
		if (coreKeys.has(key)) continue;
		const rel = `${EXTENSIONS_FOLDER}/${key}${SCHEMA_SUFFIX}`;
		if (!EXTENSION_KEY.test(key) || !existsSync(join(root, rel))) {
			errors.push(`/${key} is not a core key and has no schema in ${rel}`);
			continue;
		}
		errors.push(...validateAgainst(join(root, rel), value, `/${key}`));
	}
	for (const key of listExtensionSchemaKeys(root).filter((key) => coreKeys.has(key))) {
		errors.push(
			`${EXTENSIONS_FOLDER}/${key}${SCHEMA_SUFFIX}: an extension cannot redefine the core key ${key}`,
		);
	}
	return errors;
}
