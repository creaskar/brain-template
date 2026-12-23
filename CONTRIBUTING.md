# Contributing

Thank you for helping. This repository is the template; each company's brain lives in its own repository and is not edited here.

## Before you start

- **A bug or a small fix:** open a pull request directly.
- **A new piece, a new folder or a change to the schemas:** open an issue first and describe the problem it solves. A change to the structure affects every existing brain, so it is agreed before it is written.
- **A vulnerability:** never in a public issue; follow [`SECURITY.md`](SECURITY.md).

## Set up

It needs [Node.js](https://nodejs.org/) 24 or later, [pnpm](https://pnpm.io/) and, to render a brain, [uv](https://docs.astral.sh/uv/). The [README](README.md#install-the-tools) explains how to install them on each system.

```bash
pnpm install
pnpm test           # the scripts, against brains built in a temporary folder
pnpm typecheck
pnpm lint           # ESLint, the same config a brain receives
pnpm unused         # knip: files, exports and dependencies nothing uses
pnpm format:check
pnpm test:update    # a brain of the previous release, changed and updated to your commit (needs uv)
```

To see what a brain gets with your change, render one into a folder outside the repository. `--vcs-ref HEAD` takes your working copy, uncommitted changes included; without it Copier uses the latest release. It asks the same questions as when creating a brain:

```bash
uvx copier copy --vcs-ref HEAD . ../brain-preview
```

## What a change has to keep

- **Generic:** no company, product or client name, not even in an example.
- **Texts in two places:** what a script also writes (`llms.txt.jinja` and the empty catalog in `.partials/folders.jinja`) has to match `template/scripts/lib/`. CI renders a brain and its `pnpm check` compares them.
- **English** everywhere: the documents of this repository and the ones a brain receives, code comments, script output and test names. `pnpm test` checks that no document of this repository has a translated copy or a language selector.
- **Tests:** new logic in `template/scripts/` comes with its test in `tests/`.

## Commits and pull requests

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary` in English and in the imperative, up to 72 characters, with a body that lists each concrete change.
- A pull request does one thing and says what it changes for a brain that already exists. If it changes what a brain gets, it adds its line to the next version in [`CHANGELOG.md`](CHANGELOG.md).
- CI has to pass: the scripts, the secrets scan, a brain rendered on Linux, Windows and macOS, and a brain of the previous release updated to your commit.

## Versioning

The template follows [semantic versioning](https://semver.org/) from 1.0, and it is a promise to every brain that already exists:

- **Minor and patch versions never break a brain.** A brain updates with `copier update`, `pnpm install` and `pnpm check`, with no step by hand, and keeps its own pages, edits and deletions. The `update` job in CI proves it on every change; a change that makes it fail is either fixed or becomes a major version.
- **A major version is the only one that may break a brain**, and only with its migration: it raises `schema_version`, ships the script that moves a brain to it, adds the case to `pnpm test:update`, and its CHANGELOG entry says what a brain has to run.

## Releases

A maintainer releases a version with one command, once its CHANGELOG entry is on `main` with its date in place of `(unreleased)` and the CI of that commit is green:

```bash
pnpm release 1.2.0
```

It refuses, and says why, when the commit is not the one on `origin/main`, the working tree has changes, the entry is missing or still unreleased, a green CI is missing, or the tag already exists; otherwise it creates the signed tag `v1.2.0` and pushes it. Nobody tags by hand: a tag is what every brain installs.

## License

By contributing, you agree that your contribution is licensed under [Apache-2.0](LICENSE), like the rest of the template.
