# Brain template — how to work here

A Copier template: `copier.yml` asks the questions and `template/` is what each brain receives.

- **Generic:** no company, product or client name, not even in examples. `tests/open-core.test.ts` fails on the publisher's own terms, in the text and the file names, with `scripts/lib/open-core.ts` as the one list.
- **Texts in two places:** what a script also writes (`llms.txt.jinja`, the empty catalog in `folders.jinja`) must match `template/scripts/lib/`; CI renders a brain and its `pnpm check` compares them.
- **Partials:** the folder READMEs share one partial (`.partials/`, outside `template/` so it does not travel).
- **In English:** everything, both this repository and the brain it renders: comments, test names, script output, identifiers and documents, with no `.es.md` pairs or language selector (`tests/repo-docs.test.ts` checks this repository).
- **Verify:** `pnpm test` and `pnpm typecheck`; CI checks the render (`uvx copier copy` into a scratch folder outside the repository to try it locally).
- **Commits:** Conventional Commits in English and in the imperative, signed, one bullet per change. No push unless the owner asks.
- **Template files:** a change to a file a brain receives as is (`MANAGED_PATHS` in `template/scripts/lib/template-files.ts`) is followed by `pnpm template-files`, which rewrites `template/.template-files.json`; `pnpm test` fails while it is out of date.
- **Versions:** a version is a signed git tag and an entry in `CHANGELOG.md`; a structural change bumps `schema_version` and brings its migration script. Every change a brain gets ships in a version, and the organization's own brain receives it with `uvx copier update`, never by copying files: its `pnpm check` rejects a copy.
