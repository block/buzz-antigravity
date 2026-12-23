# Contributing to Antigravity for Buzz

Thank you for your interest in contributing to `block/buzz-antigravity`!

## Prerequisites

- **Node.js 24** (`engines.node: "24.x"`)
- **pnpm 11.8.0** (matched by `packageManager` in `package.json`)
- **sqlite3 3.37+** (exercised by shell-command tests in `src/manifest-shell.test.mjs`)

## Local setup and checks

Install dependencies from the lockfile and run the full check suite:

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` executes:

1. `tsc` — strict TypeScript type-checking
2. `vitest run` — unit, integration, UI, and manifest shell tests
3. `vite build` — builds the single self-contained `plugin.js` bundle at the repository root

Buzz installs plugins directly from the committed `manifest.json` and `plugin.js`. Before opening a pull request, verify the committed bundle matches the build output:

```sh
git diff --exit-code plugin.js
```

## Testing locally in Buzz

1. Run `pnpm build` to update `plugin.js`.
2. In Buzz Desktop, open **Settings → Plugins → Manage plugins → Add → Browse** and select your local checkout root.
3. Reload or toggle the plugin after rebuilding.

Simulated demo and UI state scripts live under `demo/` and `visual/` for automated preview verification.

## Pull request guidelines

- Keep changes focused and include tests covering observable behavior or bug regressions.
- Minimize any additions to `manifest.json` `host` capabilities (`processes`, `commands`, `files`, `mcp`, `agentHooks`) and document why each capability is required.
- Never commit API keys, OAuth tokens, personal paths, or private hostnames.
- If you modify `.github/workflows/*.yml`, update `.github/workflows/actions.lock` using `gh actions-lock` so the `Verify actions.lock` workflow stays green.

## Reporting issues and security vulnerabilities

- **Bugs and feature requests:** Open a [GitHub Issue](https://github.com/block/buzz-antigravity/issues).
- **Security vulnerabilities:** Please do not file a public issue. Report security vulnerabilities privately via [GitHub Security Advisories](https://github.com/block/buzz-antigravity/security/advisories/new) or Block's [vulnerability disclosure program](https://block.xyz/security).

## Governance, Code of Conduct, and License

This project follows Block's [Open Source Governance](./GOVERNANCE.md) and [Code of Conduct](https://github.com/block/.github/blob/main/CODE_OF_CONDUCT.md).

By contributing to this repository, you agree that your contributions will be licensed under the [Apache License, Version 2.0](./LICENSE).
