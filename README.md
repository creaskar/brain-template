<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/creaskar-brain-template-lockup-white-aurora.svg">
    <img src=".github/assets/creaskar-brain-template-lockup-color.svg" alt="Creaskar Brain Template" width="500">
  </picture>
</p>

<p align="center">
  The context of a company in one repository: identity, brand, products, architecture, decisions, operations and clients.<br>
  One source of truth for people and AI agents, created and updated with Copier.
</p>

<p align="center">
  <a href="#structure">Structure</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#visibility">Visibility</a> ·
  <a href="#create-a-brain">Create a brain</a> ·
  <a href="#first-steps">First steps</a> ·
  <a href="#update-a-brain">Update a brain</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#security">Security</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <a href="https://github.com/creaskar/brain-template/actions/workflows/ci.yml"><img src="https://github.com/creaskar/brain-template/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Copier-9.19-1E3A8A" alt="Copier 9.19">
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 24 or later">
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="Apache-2.0 license">
</p>

---

A [Copier](https://copier.readthedocs.io/) template for a company **brain**. It carries no data of any company: each brain gets the structure, the schemas, the checks and the agent commands, and fills them with its own context.

## Structure

What a new brain looks like, piece by piece:

```text
brain/
├── 00-company/           # who the company is and how it works
├── 10-brand/             # voice, naming, logos and design tokens
├── 20-product/
│   └── catalog.yaml      # every product and its status; the table and the diagram come from it
├── 30-architecture/      # how products and repositories fit together
├── 40-engineering/       # conventions shared by every repository
├── 50-operations/        # how the company runs its systems and its day to day
│   └── expenses.json     # what the company pays; the tables of the pages come from it (optional)
├── 60-clients/           # one folder per client (optional)
├── 70-decisions/         # numbered decision records (ADR)
├── inbox/
│   └── questions.md      # what the brain does not know yet
├── _generated/           # what each repository says about itself, written by automation
├── lint/                 # the lint rules Oxlint does not bring, for the scripts
├── schemas/              # JSON Schema of the configuration, the frontmatter and each data file
├── scripts/              # pnpm check, check:import, generate, review and repo:sync, in TypeScript
├── .claude/commands/     # /brain-ingest, /brain-import, /brain-adr, /brain-review and /brain-ask
├── .github/              # CI (consistency, types, format and gitleaks) and CODEOWNERS
├── .copier-answers.yml   # the answers given at creation, read by copier update
├── .template-files.json  # the template's files as its version delivered them, for pnpm check
├── AGENTS.md             # how any AI agent reads and writes the brain
├── CLAUDE.md             # imports AGENTS.md for Claude Code
├── README.md             # what the brain holds and how to use it, with CHANGELOG.md
├── brain.config.yaml     # name, languages, owners, folder visibility and GitHub presentation
├── contracts.yaml        # what other repositories read from the brain and write into _generated/
├── llms.txt              # the index an AI agent reads first, generated
├── oxlint.config.ts      # the lint of the scripts, with the rules of lint/
└── package.json
```

Every folder opens with a README that says what it holds and what it does not. `60-clients/` only exists if the company keeps client records, and `.editorconfig`, `.prettierrc` and `.gitattributes` give every brain the same format and line endings on Windows, macOS and Linux. `.gitleaks.toml` keeps gitleaks' default rules and forgives only the SHA-256 of each file in the template's record. The scripts are linted with Oxlint (`pnpm lint`: `oxlint.config.ts` with the strict rules for TypeScript and SonarJS, and `lint/` with the rules it does not bring) and checked for unused code with `knip.jsonc` (`pnpm unused`), the same as this repository's own.

## How it works

```mermaid
flowchart LR
    T["brain-template"] -- "copier copy<br/>copier update" --> B
    subgraph B["Company brain"]
        I["inbox/<br/>raw material"] -- "/brain-ingest<br/>a note, a meeting" --> D["Folders<br/>status: draft"]
        I -- "/brain-import<br/>what already exists" --> Q["List of facts"]
        Q -- "a person approves" --> D
        D -- "a person confirms" --> A["Folders<br/>status: active"]
        G["_generated/"]
    end
    O["Another brain<br/>that has the company"] -- "/brain-import<br/>only reads it" --> Q
    R["Repositories"] -- "automation" --> G
    A --> P["People<br/>on GitHub"]
    A --> L["AI agents<br/>through llms.txt"]
    A -- "files they reuse" --> R
```

- **The template** creates each brain and, later, brings it the new versions without touching its content.
- **Knowledge comes in two ways**, always as drafts, and nothing becomes `active` until a person confirms it:
  - **A note or a meeting:** `/brain-ingest` distills what is in `inbox/` in one go.
  - **What the company already has,** in `inbox/` or in another brain: `/brain-import` writes a list of facts first, and copies only what a person approves. If it comes from another brain, its owner approves before the company does.
- **People** read it on GitHub, **AI agents** start at `llms.txt` and open only what they need, and **repositories** reuse its files (brand tokens, the product catalog) and write what they say about themselves into `_generated/`.

## Visibility

Each folder declares in `brain.config.yaml` the most open visibility a document in it may have. A document may be more closed than its folder, never more open, and `pnpm check` enforces it.

| Folder             | Visibility   |
| ------------------ | ------------ |
| `00-company/`      | internal     |
| `10-brand/`        | internal     |
| `20-product/`      | internal     |
| `30-architecture/` | internal     |
| `40-engineering/`  | public       |
| `50-operations/`   | internal     |
| `60-clients/`      | confidential |
| `70-decisions/`    | internal     |

- **`public`:** anyone reads it, and it may go to public repositories, the website and client projects.
- **`internal`:** the company team reads it, and it may go to the company's own repositories and products, never to a client project.
- **`confidential`:** whoever works with that client reads it, and it never leaves the brain.

## Create a brain

It works on its own: no other Creaskar product is needed, and on Windows, macOS and Linux alike, which CI proves on every change.

### Install the tools

It needs [uv](https://docs.astral.sh/uv/), which runs Copier without installing it or Python (`uvx` fetches both the first time), [Node.js](https://nodejs.org/) 24 or later, [pnpm](https://pnpm.io/) and, to publish the brain, the [GitHub CLI](https://cli.github.com/). Skip what you already have.

**Windows** (PowerShell, with winget):

```powershell
winget install --id astral-sh.uv -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id pnpm.pnpm -e
winget install --id GitHub.cli -e
```

**macOS** (with [Homebrew](https://brew.sh/)):

```bash
brew install uv node pnpm gh
```

**Linux:** uv and pnpm with their official installers; Node.js and the GitHub CLI from [nodejs.org](https://nodejs.org/en/download) and [your distribution's package](https://github.com/cli/cli/blob/trunk/docs/install_linux.md).

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
curl -fsSL https://get.pnpm.io/install.sh | sh -
```

Then open a new terminal, check that each one answers and sign in to GitHub:

```bash
uv --version
node --version
pnpm --version
gh auth login
```

### Steps

1. **Generate it.** Copier asks for the company name, a short slug, a one-line description, the owners, and whether the brain keeps client records. The answers stay in `.copier-answers.yml`. Generate it next to the repositories it serves, so they find it at `../brain`.

   ```bash
   uvx copier copy gh:creaskar/brain-template brain
   cd brain
   ```

2. **Check it.** A new brain is consistent from the first commit.

   ```bash
   pnpm install
   pnpm check
   ```

3. **Publish it in your organization**, as a private repository: it will hold internal context. `pnpm repo:sync` gives it the description and topics of the `repository` block in `brain.config.yaml`, and `pnpm repo:sync --check` tells you later if GitHub drifted from it.

   ```bash
   git init -b main
   git add .
   git commit -m "chore: create the brain"
   gh repo create example-org/brain --private --source . --push
   pnpm repo:sync
   ```

4. **Open it with your AI agent.** `AGENTS.md` tells any agent what to read first and how to keep the brain consistent; `CLAUDE.md` imports it for Claude Code.

5. **Fill it**, following [First steps](#first-steps).

## First steps

The first hour with a new brain, from what the company already has to an agent that answers with it. The `/brain-*` commands are for Claude Code; any other agent can follow the same files in `.claude/commands/`.

1. **Drop in what you already have.** Notes, the pitch, a wiki export, a meeting summary: copies of the files in `inbox/`, raw. Git ignores them, but your AI agent reads them, so their text reaches its provider.
2. **Import it.** `/brain-import` first writes a list of every fact, with what goes in, what is a question and what stays out, and waits for your yes. Then it writes the approved ones as `draft` pages, `pnpm check:import` compares them with the list, and the copies are deleted only when you say the brain is right. It also reads another brain that already holds the company's knowledge. From then on, for a note or a meeting, `/brain-ingest` does it in one go.
3. **Review and confirm.** Answer `inbox/questions.md`, read the drafts and turn what is right into `status: active`: a decision only when a person approves it, a fact once it is checked against its source. What nobody knows yet stays a `draft`, with its question in `inbox/questions.md`.
4. **List your products** in `20-product/catalog.yaml`, each with its status (`idea` to `live`). `pnpm generate` builds the table and the dependency diagram from it.
5. **Record a decision.** `/brain-adr "Title of the decision"` creates the next numbered record in `70-decisions/`, with its context, alternatives and consequences.
6. **Ask it.** `/brain-ask "What do we sell, and to whom?"` answers only with the brain and cites each file; what it does not know becomes a question in `inbox/`.

From then on, CI runs `pnpm check` on every push to `main` and every pull request, and once in a while `/brain-review` lists what fell out of date. Whether people push directly or through pull requests is your decision: record it with `/brain-adr`, and add a ruleset that requires reviews if you want them mandatory.

## Update a brain

```bash
uvx copier update --defaults
pnpm install
pnpm check
```

Copier brings the changes of the template since the version the brain was created with, and leaves the content of the company alone. Each release is listed in [`CHANGELOG.md`](CHANGELOG.md); read it before updating, and commit the update alone so it is easy to review or revert.

### Versions

From 1.0 the template follows [semantic versioning](https://semver.org/), and that is a promise to every brain:

- **A minor or patch version never asks you to touch your brain by hand.** `copier update`, `pnpm install` and `pnpm check` are enough, and your own pages, edits and deletions stay as you left them.
- **Only a major version may break a brain**, and its CHANGELOG entry says what to run. When it changes the shape of `brain.config.yaml`, it also ships its migration step (a new `schema_version` and the script that moves the brain to it) with its test.

CI holds the template to it: on every change it updates a brain created with the previous release and already changed as a company would (a merged page and `AGENTS.md` edited, a page added, a page deleted), and fails if the update leaves a conflict, loses one of those changes or breaks the brain's checks.

### Where each file is changed

Everything in a brain belongs to the company: it lives in the company's own repository, and nothing is ever sent back. `copier update` only downloads the template's new version; the template does not know who uses it. What follows is where a change to each file has to be made so an update does not undo it.

- **Changed in the brain, never touched by an update:** the documents of the numbered folders, `catalog.yaml`, `contracts.yaml`, `brain.config.yaml`, `README.md` and `CHANGELOG.md`.
- **Changed in the template (or a fork of it), replaced by an update:** `scripts/`, `schemas/`, `lint/`, `.github/workflows/` and the tooling configuration; the full list is `.template-files.json`. In `scripts/`, `schemas/` and `lint/`, `pnpm check` also fails on a file of the brain's own: keep it in another folder.
- **Changed in either, merged by an update:** `AGENTS.md`, the folders' READMEs and `.claude/commands/`. Copier keeps your edits and shows a conflict where both changed.

`pnpm check` fails when a file of the second group was edited in the brain, because the next update would overwrite that edit without warning. To own those files too, see [Leaving the template](#leaving-the-template).

### Changing something of the template

- **For everyone:** open an issue or a pull request here. Once it is released, every brain gets it with `copier update`.
- **Only for your company:** fork this template, change the fork, and point the brain at it once with `uvx copier update --vcs-ref <tag>` after editing `_src_path` in `.copier-answers.yml`. Your brain keeps receiving updates, now from your fork, which can still pull ours.
- **A setting, not a file:** most differences between companies are answers or configuration (`brain.config.yaml`). Prefer those before forking.
- **A block of another template:** another template can add a top-level block to `brain.config.yaml` with its schema in `extensions/<key>.schema.json`. `pnpm check` validates the block against that schema and rejects a block without one.
- **Files of another template:** a template applied next to this one, with its own answers file, records what it delivered in `.template-files.<key>.json`. `pnpm check` compares those files as it does its own, and fails if two templates claim the same file or if another one delivers into what this template manages. Its only places there are `scripts/<key>/`, for its scripts, and `.github/workflows/<key>.yml` or `<key>-*.yml`, for its workflows.
- **Files another template generates:** its `scripts/<key>/generated.ts` exports `buildGeneratedFiles(root)`, which resolves to `{ files: [{ rel, content }], errors }`. `pnpm generate` writes those files, and `pnpm check` adds a `generated (scripts/<key>)` step that fails while one is missing or differs, or when the extension cannot be loaded, does not export the function, throws, or reports an error. A file outside the brain, or one that this template or another extension already generates, is refused, naming both. A brain without such a file runs the same steps as before.

### Leaving the template

A brain can stop following the template and become entirely the company's own. It is a one-way step: it receives no more updates, and coming back later means comparing by hand.

1. Delete `.copier-answers.yml` and `.template-files.json`, and commit both deletions together. Without both, `pnpm check` stops comparing files with the template; with only one, it says which is missing.
2. Every file is now yours: edit the scripts or the schemas as you need.
3. Rename what now says "template" if it misleads (the `template` check, the CODEOWNERS comment).

## Language

Each company chooses the language of its documents: the first of `languages` in `brain.config.yaml`, English unless it changes it. `AGENTS.md`, `CLAUDE.md`, and folder, file and key names stay in English, so the agents and the scripts read every brain the same way. The pages the template delivers come in English until the company rewrites them. A second language in that list means a translation next to each document (`X.<language>.md`), which `pnpm check` requires; without one there are no translated copies. Translations of what a product shows, such as the names in `catalog.yaml`, stay in the data that carries them.

## Develop the template

```bash
pnpm install
pnpm test        # the scripts, against brains built in a temporary folder
pnpm typecheck
pnpm lint        # Oxlint, the same config a brain receives
pnpm unused      # knip: files, exports and dependencies nothing uses
```

CI also renders the fullest brain (with clients) on Linux, Windows and macOS and the smallest one on Linux, and runs its own `pnpm check`, types, lint, unused code and format: a template text that does not match what `pnpm generate` writes fails there. It updates a brain of the previous release to the change too (`pnpm test:update`, see [Versions](#versions)). The documents of this repository are checked too: English only, with working links.

A name like `{% if has_clients %}60-clients{% endif %}` in `template/` is not broken: that is how Copier names a folder that depends on an answer. It only exists in the brain when the answer asks for it, and there it gets its real name (`60-clients/`). Files ending in `.jinja` lose that ending when rendered.

## Conventions

- **Generic:** nothing here names a company or a product; that belongs in each brain. `pnpm test` fails on any term of the list in `scripts/lib/open-core.ts`, in the text or the name of any file: the publisher's own products, repositories, issues and its way of running engineering. The failure gives the file, the line and the word.
- **One source:** a text that a script also writes (the index, the empty catalog) is compared in CI against the script.
- **Semantic versions:** a release is a git tag; only a major version breaks existing brains, and it raises `schema_version` and ships its migration ([Versions](#versions)).

## Contributing

Issues and pull requests are welcome. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to set up the template, what a change has to keep and how it gets reviewed. Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Security

A vulnerability is reported privately, never in a public issue: [`SECURITY.md`](SECURITY.md).

## License

[Apache-2.0](LICENSE), with its copyright in [NOTICE](NOTICE). The brains you create with this template are yours, under the license you choose. The Creaskar name and logo are not covered by the license.
