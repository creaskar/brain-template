# Changelog

Every release of the template, newest first. Versions follow [semantic versioning](https://semver.org/): a major version may break a brain, and says how to upgrade. `schema_version` changes only when the shape of `brain.config.yaml` changes, and then the release ships its migration.

## 2.7.0 (unreleased)

- **A brain's scripts are linted with Oxlint, in about a second**, and ESLint is gone. `oxlint.config.ts` takes the place of `eslint.config.mjs`, with the same strict rules for TypeScript and SonarJS's recommended profile. SonarJS's rules that ask for types would be silent inside Oxlint: `lint/sonar-way.mjs` turns them off and says who does the job of each one, and `lint/` brings the ones nobody else had, with the shape of the names. An exception that does not give its reason fails.
- **A brain waits 24 hours before it installs a new version of a package**: `pnpm-workspace.yaml` comes with `minimumReleaseAge: 1440`, and `pnpm install` fails when the lockfile brings a younger one. pnpm waits by default, but only a written value is strict. `pnpm check` compares the file with the template's, like `package.json`.
- **`pnpm access:sync` can add what `00-company/access.yaml` declares and GitHub lacks**: `--plan` prints in JSON one item per setting, owner, team, team member, invitation, team role and outside collaborator, with `present` and the `gh api` commands that would add it. `--apply` shows that plan, asks for the organization's name typed in a terminal and runs the commands, through `gh` and its session, so no token is passed nor printed; then it reads the organization again and exits with an error while something is still to do. GitHub puts whoever creates a team in it, so the plan has one item that takes them out of the new team when the file does not name them. It never takes away an access that was there before: an access GitHub has and the file does not (a pending invitation included), a role higher than the file's, or a base permission or repository creation that would leave someone without what they have today, is an `extra` item with no command, and the plan says how many people it affects. An invitation already sent is counted when it gives the file's level: a higher one is an `extra`, and a lower, failed or expired one is named and never sent again on its own. One sent to an email address is an `extra` with its role and its id, never the address. An outside collaborator of the file who is already a member of the organization has no command: a person decides which they are. Requiring 2FA and making an owner stay steps for a person, with the GitHub page that says why. A repository the file names and the organization does not have yet waits instead of failing.
- **`--apply` runs exactly the plan a person confirmed**: once the name is typed it reads the file and GitHub again, and if the plan changed it stops, changes nothing and shows the new one. It also stops at the first command that fails, and says what was added and what was not. A program that shows the plan in its own window confirms it with `--apply --confirm-from-stdin`: one JSON object with the name the person typed and the `digest` that `--plan` prints. That option refuses to run inside Claude Code, so an agent does not run it by mistake.
- **`pnpm access:init` writes a brain's first `00-company/access.yaml`**: from `--organization` and one `--repository` or more, with 2FA required, no base permission, repository creation closed, whoever runs it as the owner, and the teams `contributors`, `requesters` and `readers` without members. It changes nothing on GitHub, and a file that already exists stays as it is.
- **`access.yaml` and GitHub are compared without telling capitals apart**, in `--check` too: GitHub reads `Ana` and `ana` as one person. `pnpm check` fails when the file names the same login or repository twice in one place with different capitals.
- **A question that only a person can answer has a fixed form in `inbox/questions.md`**: who asks, since when, the document that waits, and a `question` block with what changes, the recommendation and what to choose from. An application of the team can show it with buttons and send the answer to who asked. `inbox/README.md` explains it, and `pnpm check` has a new step, `questions`, that names one nobody could read whole, one whose block does not open, and any other text in the lines that travel with the answer. A doubt of the team stays as it was, a line without a block, and passes.
- **What the company pays can live in one file**, `50-operations/expenses.json`: each service with what it is for, when it is charged, its price or what each month cost, its limit and the day each figure was read (`schemas/expenses.schema.json`). A page takes a table from it by adding `<!-- generated:expenses:start -->` and `<!-- generated:expenses:end -->`, or the same with `expense-limits` for the limits, and `pnpm generate` fills it. `pnpm check` fails when a page and the file no longer match, when a service or a month is there twice, and when a figure does not say the day it was read. What nobody read is written «not noted», never a zero. The file is optional, and an application of the team can read it as it is.
- **A company can say the colors and the logo its documents are made with**, in an optional `brand` block of `brain.config.yaml`: `main`, `accent` and `logo`. An application of the team can read it, for example to save a report as a PDF. `pnpm check` has a new step, `brand`: with a `10-brand/tokens/colors.tokens.json`, both colors have to be of it, so the palette still has one source; each is readable with white; and the logo is a PNG, JPG or WebP of `10-brand/`, up to 512 KB and never through a link. An SVG is refused, since it can carry code. `schema_version` stays 1: a brain without the block is as valid as before.

Upgrading: `copier update` as always, then `pnpm install` and `pnpm lint`. An exception written in a script as `eslint-disable-next-line` no longer counts: write it as `oxlint-disable-next-line <rule> -- <reason>`. `lint/` is now a folder of the template, like `scripts/` and `schemas/`: a brain that already has files of its own there moves them to another folder before it updates, or `pnpm check` fails naming each one. A lint rule of your own goes in the template or in your fork, since `oxlint.config.ts` is the template's too. In a brain that already has a `pnpm-workspace.yaml` of its own, take the template's: `pnpm check` fails with any other. `pnpm access:sync --apply` is for a person who owns the organization, never for an agent: a company whose agents work in a terminal with an owner's `gh` session denies it to them in its own hooks.

## 2.6.0 (2026-12-23)

- **Another template can have `pnpm generate` write its files and `pnpm check` compare them**: a `scripts/<key>/generated.ts` that exports `buildGeneratedFiles(root)` is an extension (`scripts/lib/extensions.ts`). `pnpm check` gives each one its own `generated (scripts/<key>)` step. The step fails while a file it generates is missing or differs, naming `pnpm generate`. It also fails when the extension cannot be loaded, does not export the function, throws, resolves to something else, or reports an error of its own: an extension is never skipped in silence. A file outside the brain, or one that this template or another extension already generates, is refused with both names.

Upgrading: nothing to do; a brain without extensions runs the same steps as before.

## 2.5.0 (2026-12-22)

- **A company chooses the language of its brain**: the brain's `AGENTS.md` and README say that documents go in the first of `languages` in `brain.config.yaml`, which the scripts already read, instead of always in English. A new brain still starts in English, and `AGENTS.md`, `CLAUDE.md`, and folder, file and key names stay in it.
- **`AGENTS.md` no longer says that `pnpm check` fails when it is edited**: it never did. A company may add its own rules there, in the folders' READMEs and in `.claude/commands/`, and an update merges both.
- **The README says who makes a page `active`, as `AGENTS.md` already did**: a decision only when a person approves it, a fact once it is checked against its source. It used to promise that nothing was `active` until a person said so.

Upgrading: `copier update` as always. It leaves a brain's own `README.md` alone, so its «First steps» and «Conventions» keep the old sentences until you change them.

## 2.4.0 (2026-12-22)

- **Who can do what in the GitHub organization can live in one file**: `00-company/access.yaml` declares the organization's settings (2FA, base permission, repository creation), its owners (at most two), each team with its members and its role on each repository, and its outside collaborators. `schemas/access.schema.json` validates it in `pnpm check`. `pnpm access:sync --check`, run as an owner of the organization, compares it with GitHub and names each access given or taken by hand. It only reads: applying the file is not part of this release.
- **gitleaks no longer reads a file's hash as a key**: `.gitleaks.toml`, in this repository and in the brain, keeps gitleaks' default rules and forgives a value only when it is exactly a SHA-256 inside a `.template-files*.json` record. A path with a word such as `access` had made `generic-api-key` fail the Secrets job.

Upgrading: nothing to do; the file is optional, and a brain without it passes `pnpm check` as before.

## 2.3.1 (2026-12-18)

- **A reviewed Dependabot pull request merges itself**: once labelled `dependabot: merge`, `.github/workflows/dependabot-merge.yml` merges it through its own GitHub App, unless it brings a major version or changes `.github/`, which a person merges and the workflow says why. A ruleset in `.github/rulesets/` makes `main` require every check of `ci.yml`, so the app never merges a red pull request.

Upgrading: nothing to do in a brain. The change is this repository's own CI.

## 2.3.0 (2026-12-10)

- **Another template can bring its own scripts and workflows**: by the key of its record, `.template-files.<key>.json`, it may deliver scripts in `scripts/<key>/` and workflows as `.github/workflows/<key>.yml` or `<key>-*.yml`, the only paths of its own inside what brain-template manages. `schemas/` and the tooling files stay brain-template's alone, a script of the brain's own in `scripts/<key>/` still fails, and a path in two records fails as before. A key whose slots hold a path brain-template delivers (`lib`, for `scripts/lib/`; `check`, for `check.yml`) is refused. `knip.jsonc` takes the scripts of `scripts/<key>/` as entries.

Upgrading: nothing to do; `copier update` as always.

## 2.2.1 (2026-12-10)

- **Prettier leaves alone the answers and record of every template a brain applies**: the brain's `.prettierignore` names `.copier-answers*.yml` and `.template-files*.json`, so a second template applied next to this one with its own answers file (`-a`) does not fail `pnpm format:check` with the files Copier and its tools rewrite.

## 2.2.0 (2026-12-09)

- **The scripts are linted, here and in every brain**: `eslint.config.mjs` (typescript-eslint's strict-type-checked and stylistic-type-checked presets, SonarJS's recommended profile, the rules SonarLint's "Sonar way" borrows from ESLint core, unicorn and promise, and the shape of the names) and `knip.jsonc` (files, exports and dependencies nothing uses) come with a brain, listed in `.template-files.json`. `pnpm lint` and `pnpm unused` run in the brain's `check.yml` and in this repository's CI, and a test keeps the root's ESLint config and the brain's the same.
- The brain's scripts follow the new rules: five long checks split into smaller functions (`checks.ts`, `contracts.ts`, `review.ts`), with the same messages in the same order.

Upgrading: nothing to do; `copier update` as always, then `pnpm install`.

## 2.1.0 (2026-12-08)

- **Another template applied to the same brain keeps its own record**, `.template-files.<name>.json`, next to `.template-files.json`. `pnpm check` compares its files the same way, and fails when a file is in two records or when another template delivers into what only brain-template manages (`scripts/`, `schemas/` and the tooling files).

Upgrading: nothing to do; `copier update` as always.

## 2.0.0 (2026-12-08)

The first open release. It comes from the private template up to 1.2.0, whose history stays there, without its agent office.

- **The agent office left the template**: the `agent_office`, `github_organization` and `office_issue_repository` questions, the `50-operations/agent-office/` pages, `agent-office-setup.md`, `agent-office-roles.md`, the `office:` block of `brain.config.yaml` with its schema, and the `office.json` that `pnpm generate` wrote from it.
- **Another template can add a top-level block to `brain.config.yaml`**, with its schema in `extensions/<key>.schema.json`. `pnpm check` validates the block against it, rejects a block without one, and does not let an extension redefine a core key.
- **`source: human`** is a page a person wrote or one of the brain's owners approved.

Upgrading from 1.x: a brain without the agent office has nothing to do; `copier update` as always. A brain with it gets its office from where its company keeps it, before updating: this release no longer delivers its pages, and `pnpm check` rejects the `office:` block until a template delivers its schema in `extensions/`. `schema_version` stays 1: the shape of the core configuration did not change.
