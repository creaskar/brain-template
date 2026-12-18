# Security

## Supported versions

Only the latest release receives fixes. A brain gets them with `uvx copier update`; each release is listed in [`CHANGELOG.md`](CHANGELOG.md).

## Report a vulnerability

Do not open a public issue. Report it privately in one of these ways:

1. **On GitHub:** in this repository, open **Security**, then **Report a vulnerability**, and fill in the form.
2. **By email:** write to `security@creaskar.com` with the subject `Security: brain-template`.

Include what is affected (a script, the CI workflow, a generated file), the steps to reproduce it and the impact you see. You get an answer that confirms the report, and you are kept informed until it is fixed. Once the fix is released, the report is published with credit to you, unless you prefer otherwise.

## Dependencies

Dependabot updates the dependencies here and the ones a brain receives (`/template`), together with the workflow actions: one grouped pull request a month, seven days after a release, without major versions ([`.github/dependabot.yml`](.github/dependabot.yml)). Once reviewed and labelled `dependabot: merge`, a pull request is merged by [`.github/workflows/dependabot-merge.yml`](.github/workflows/dependabot-merge.yml) through its own GitHub App, only with every check of the CI green ([`.github/rulesets/`](.github/rulesets/require-ci-on-pull-requests.json)), and never a major version or a change to `.github/`, which a person merges. A brain has no Dependabot of its own, because its `package.json`, lockfile and workflows come from the template as they are: the bumps reach it in a release. Its vulnerability alerts stay on in its own repository. `tests/action-pins.test.ts` keeps the brain's workflows on the same pinned commits as this repository's CI.

## Scope

- **In scope:** the scripts in `template/scripts/`, the CI workflow a brain gets, and anything in this repository that could leak a secret or run code a user did not expect.
- **Out of scope:** the content of a brain, which belongs to its company, and vulnerabilities in Copier, Node.js or pnpm themselves, which go to their own projects.
