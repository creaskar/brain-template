import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "prettier";
import { describe, expect, it } from "vitest";
import {
	ACCESS_FILE,
	listAccessFileErrors,
	readAccessFile,
} from "../template/scripts/lib/access.ts";
import { buildFirstAccess, ensureAccessFile } from "../template/scripts/lib/access-init.ts";
import { buildAccessPlan } from "../template/scripts/lib/access-plan.ts";

const INPUT = { organization: "example", owner: "director", repositories: ["brain", "core"] };

function makeBrain(): string {
	const root = mkdtempSync(join(tmpdir(), "access-init-"));
	cpSync(join(import.meta.dirname, "../template/schemas"), join(root, "schemas"), {
		recursive: true,
	});
	return root;
}

describe("ensureAccessFile", () => {
	it("writes a file the brain's check accepts and reads back the same", () => {
		const root = makeBrain();
		expect(ensureAccessFile(root, INPUT)).toBe(true);
		expect(listAccessFileErrors(root)).toEqual([]);
		expect(readAccessFile(root)).toEqual(buildFirstAccess(INPUT));
	});

	it("writes it as the brain's prettier leaves it", async () => {
		const root = makeBrain();
		ensureAccessFile(root, INPUT);
		const text = readFileSync(join(root, ACCESS_FILE), "utf8");
		expect(await check(text, { parser: "yaml", printWidth: 100, useTabs: true })).toBe(true);
	});

	it("starts closed: only the owner has access, and no team has members", () => {
		const access = buildFirstAccess(INPUT);
		expect(access.settings).toEqual({
			two_factor_required: true,
			default_repository_permission: "none",
			members_can_create_repositories: false,
		});
		expect(access.owners).toEqual(["director"]);
		expect(access.outside_collaborators).toEqual({});
		expect(access.teams).toEqual({
			contributors: { members: [], repositories: { brain: "write", core: "write" } },
			requesters: { members: [], repositories: { brain: "triage", core: "triage" } },
			readers: { members: [], repositories: { brain: "read", core: "read" } },
		});
	});

	it("leaves a file that already exists as it is", () => {
		const root = makeBrain();
		mkdirSync(join(root, "00-company"));
		writeFileSync(join(root, ACCESS_FILE), "organization: other\n");
		expect(ensureAccessFile(root, INPUT)).toBe(false);
		expect(readFileSync(join(root, ACCESS_FILE), "utf8")).toBe("organization: other\n");
	});

	it.each([
		["an organization with a path", { ...INPUT, organization: "../other" }],
		["a repository with its owner", { ...INPUT, repositories: ["example/core"] }],
		["an empty owner", { ...INPUT, owner: "" }],
		["a repository twice", { ...INPUT, repositories: ["core", "Core"] }],
	])("writes nothing with %s", (_case, input) => {
		const root = makeBrain();
		expect(() => ensureAccessFile(root, input)).toThrow(ACCESS_FILE);
		expect(existsSync(join(root, ACCESS_FILE))).toBe(false);
	});

	it("gives a plan that invites nobody and makes no owner", () => {
		const { organization, ...wanted } = buildFirstAccess(INPUT);
		const plan = buildAccessPlan(organization, wanted, {
			viewer: "director",
			settings: { ...wanted.settings, two_factor_required: false },
			owners: ["director"],
			teams: {},
			outside_collaborators: {},
			members: ["director"],
			repositories: ["brain", "core"],
			invitations: [],
			repository_invitations: [],
			email_invitations: [],
		});
		const paths = plan.items.flatMap((item) => item.commands.map(({ args }) => args.join(" ")));
		expect(paths.length).toBeGreaterThan(0);
		expect(
			paths.filter((path) => /PUT .*memberships|invitations|collaborators/.test(path)),
		).toEqual([]);
	});
});
