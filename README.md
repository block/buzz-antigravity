# Antigravity for Buzz

A [Buzz](https://github.com/block/buzz-app) plugin that runs [Google Antigravity](https://antigravity.google) (`agy acp`, CLI 1.5.1+) as a local Buzz agent on macOS and Linux (requires Buzz 1.0.22+).

Antigravity keeps its own credentials, models, and skills, and communicates back to Buzz through Buzz's MCP tools. On Windows, the plugin cleanly skips registering the harness.

## Install in Buzz

**One-click install:** Open this link in Buzz:

```
buzz://plugin-install/?repository=https%3A%2F%2Fgithub.com%2Fblock%2Fbuzz-antigravity&ref=main
```

**From the Community Marketplace:** Open **Agents → Marketplace** in Buzz and install **Antigravity**.

**From Git:** Open **Settings → Plugins → Manage plugins → Add → Git repository**, enter `https://github.com/block/buzz-antigravity` (branch `main`), and enable **Antigravity**.

**From a local checkout:**

```sh
pnpm install --frozen-lockfile
pnpm build
```

Then open **Settings → Plugins → Manage plugins → Add → Browse** and select the repository root.

## Getting started

1. Install this plugin, then open **Settings → Agent setup** (or **New agent → Create a new agent** with **Antigravity** as the **Harness**).
2. If `agy` is missing or older than `1.5.1`, click **Install Antigravity** (or **Update Antigravity**), or install it manually with [Google's install guide](https://antigravity.google/docs/getting-started).
3. Open **Settings → Agent setup → Antigravity** (or click **Sign in…** in **Create a new agent**) and pick a **Sign-in method**. Sign-in is shared across all Antigravity agents on this computer, and you can create an agent before signing in.
4. Mention your agent in any channel or thread to start a conversation.

## Installing & updating `agy`

The built-in installer runs a fixed manifest command (never piping a remote script into `bash`): it fetches Google's release manifest for macOS or glibc Linux (reporting a clear unsupported message on musl Linux without downloading), downloads only from Google's public release storage (`storage.googleapis.com/antigravity-public/antigravity-cli/`), verifies the SHA-512 checksum, and installs `agy` into `~/.local/bin`.

Once installed, click **Check for updates** in **Settings → Agent setup → Antigravity** (or wait for the hourly background check when installed by Buzz) and click **Update to X.Y.Z** to update `~/.local/bin/agy` without interrupting sign-in or active agents. If your `agy` binary comes from another `PATH` location such as Homebrew, update it through that package manager.

## Sign-in methods

Four sign-in methods are supported:

- **Google account**: signs in with a consumer Google account (Google AI Pro, AI Ultra, AI Plus, Free) or Google Workspace account in your browser via Antigravity's unified OAuth flow (`oauth-personal`), with no GCP project required and in-place **Sign in again** (requires `agy` 1.5.28+ for isolated file token storage).
- **Gemini Enterprise**: requires a **GCP project** and multi-region **GCP location** (`global` recommended; `us` or `eu` incur a regional Vertex surcharge), completing OAuth in your browser.
- **Gemini API key** (default): reads `GEMINI_API_KEY` from your login shell on each `agy` launch (honoring `BUZZ_LOGIN_SHELL_ADDITIONAL_EXPORTS` exclusions such as `!GEMINI_API_KEY`); Buzz never stores the key. [Generate a Gemini API key](https://ai.google.dev/gemini-api/docs/api-key) and export it in your shell profile.
- **Agent Platform (Vertex AI)**: requires a **GCP project** and **GCP location** (`global` recommended) and authenticates via Application Default Credentials (`gcloud auth application-default login` or `GOOGLE_APPLICATION_CREDENTIALS`).

Local profile state and credentials are stored under `${XDG_STATE_HOME:-~/.local/state}/buzz-antigravity` (`umask 077`, `chmod 700`) with `AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1` and `AGY_ACP_FORCE_FILE_STORAGE=1`. Existing user configuration (`~/.gemini/config/mcp_config.json`, `~/.gemini/config/rules`, `AGENTS.md`, `GEMINI.md`) and discovered skill directories (`~/.agents/skills`, `~/.gemini/config/skills`, `~/.gemini/antigravity-cli/skills`) are linked into the main profile. Non-browser status checks and model refreshes run in an auth-only sibling profile (`buzz-antigravity-helper`) so external MCP servers never start during setup.

## Permissions & security model

- **Unattended execution:** Antigravity runs with `--dangerously-skip-permissions` so turns and detached subagents can finish unattended. ACP permission prompts with an allow option are approved automatically, while interactive prompts (`interaction_*`), post-**Stop** prompts, and prompts without an allow option are cancelled.
- **Questions & cancellation:** When `agy` calls `ask_question`, the plugin posts the question and choices to the Buzz thread tagging the agent owner. Clicking **Stop** sends ACP `session/cancel`.
- **Protected agents:** Because Antigravity executes tools inside its own `agy` process, Buzz cannot confine tool execution and protected agents are not supported.
- **Environment variable isolation:** The plugin forwards Buzz's device-wide and per-agent environment variables on turn spawns only (never on setup or model-refresh probes), and enforces auth/runtime isolation so saved environment variables cannot override the active sign-in mode or hook bridge variables.

## Activity & local storage

The **Activity** tab renders prompts, authors, plans, thoughts, tool calls, diffs, nested subagent and swarm activity, notices, compaction summaries, context usage, and outcomes using Buzz's native transcript viewer, folding succeeded Buzz message sends into their posted replies.

- **Storage:** persisted via Buzz's native agent storage (`ctx.agents.storage`) under `com.squareup.antigravity.activity.v1/<agent>/<conversation>`, with transparent one-time migration from legacy `localStorage` entries.
- **Retention:** bounded to `1,000,000` serialized characters across Antigravity agents, 30 conversations per agent, and 50 turns per conversation. Deleting an agent prunes its stored activity.

## Architecture & runtime behavior

- **Sessions & warm pool:** Maintains one continuing `agy` session per thread (or per channel when configured) across restarts, supports assigned conversation folders and missing-folder fallback, keeps healthy sessions warm up to 30 minutes idle, pins live background work (commands, workflows, schedules, swarms, subagents, or open questions) up to 4 hours, caps consecutive background wakes at 8, and cooperates with Buzz's shared process limits. Detailed turn diagnostics require `sqlite3` 3.37+.
- **Loopback MCP & attachments:** Exposes Buzz tools over a loopback HTTP MCP server authenticated with a 256-bit bearer token, detects `"buzz"` server collisions in `~/.gemini/config/mcp_config.json`, and forwards images (up to 10 MiB each), PDFs (up to 15 MiB inline), audio (up to 15 MiB inline), and text attachments (up to 15 MiB total inline; larger files up to 50 MiB fall back to disk paths), plus `!` folder chips and `/` skill chips.
- **Buzz plugin hooks & `AGENTS.md`:** Bridges Buzz's `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Stop`, and `SubagentStop` hooks into `agy` via standalone `<profile>/config/hooks.json` (`buzz-hook.sh`) over a shared loopback hook bridge, denying tool calls fail-closed if the bridge is unavailable. Passes `--add-dir <workspace>` so workspace `AGENTS.md` files load alongside assigned repository instructions.

## Known upstream workaround: per-conversation data folders

Because `agy` restarts interrupted conversations of another live `agy` process sharing the same data folder ([google-antigravity/antigravity-cli#1814](https://github.com/google-antigravity/antigravity-cli/issues/1814), [#2159](https://github.com/google-antigravity/antigravity-cli/issues/2159)), each conversation currently runs in an isolated `sessions/<id>/` directory under `buzz-antigravity` (`ONE_DATA_FOLDER_PER_CONVERSATION` in `src/state.ts`) with atomic slot migration and startup orphan cleanup.

Once upstream `#1814` / `#2159` is resolved and verified across consecutive shared-folder runs, this isolation can be retired by migrating `sessions/<id>/` back to `antigravity-acp/`, setting `ONE_DATA_FOLDER_PER_CONVERSATION = false`, and removing the slot/move hooks in `src/state.ts` and `manifest.json`.

## Development

Requires **Node 24** and **pnpm 11.8.0**:

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs TypeScript type-checking (`tsc`), the full test suite (`vitest run`), and rebuilds the committed root `plugin.js` (`vite build`). Confirm `git diff --exit-code plugin.js` is clean before opening a pull request.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development workflow, local Buzz testing, and pull request guidelines.

## Acknowledgments

Parts of this plugin's Google Antigravity (`agy`) ACP compatibility, error classification, and session/subagent lifecycle handling follow patterns from [T3 Code](https://github.com/pingdotgg/t3code) (MIT License, Copyright (c) 2026 T3 Tools Inc.). See [NOTICE.md](./NOTICE.md) for full attribution details.

## Project Resources

| Resource | Description |
| --- | --- |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | How to build, test, and contribute |
| [CODEOWNERS](./CODEOWNERS) | Project maintainers |
| [GOVERNANCE.md](./GOVERNANCE.md) | Block Open Source Project governance |
| [LICENSE](./LICENSE) | Apache License, Version 2.0 |
| [NOTICE.md](./NOTICE.md) | Third-party attribution notices |
