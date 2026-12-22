# Backlog · Workspace

Repository structure, toolchain and agent tooling. The format and the ID rule are in the [backlog README](README.md).

- **P30-3 · Type-aware Oxlint.** `oxlint --type-aware` (needs `oxlint-tsgolint`, which runs on TS
  7) is not part of `lint`. Its findings are mostly `unbound-method` on destructured React hooks in
  `apps/tonwerk/ui/src/views/`, with `await-thenable` and `no-floating-promises` among the rest.
  First step: triage those two — either can hide a real ordering bug — switch off what fires only
  on React idiom, then add `--type-aware` to `lint`. Separately, `bun audit` reports advisories up
  to critical severity in the dependency tree; read them and upgrade.
- **WS-1 · `scripts/validate.ts` is one script of several thousand lines**
  (`wc -l scripts/validate.ts`), so no rule can run on its own. Redaktion needs exactly that to
  validate only the file it saved (P26-16). First step: list the rule families and their inputs.
  Then move them, one family per change, into a registry in `@da/content` whose rules each declare
  the files they read, with `validate.ts` as a thin runner.
- **WS-2 · The packages' tests live in `tests/`**, none beside the package it tests
  (`find packages -name '*.test.*' -not -path '*/node_modules/*'` finds none). A package's tests
  cannot run, move or be read with the package. First step: move `@da/grading`'s tests beside its
  sources and make `bun test` pick both up. Then decide per package.
