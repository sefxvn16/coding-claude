# Sources

Details of the sources that README, the skills and their references cite as `[Sn]`. This file has no size limit; nobody needs to read it to use the plugin. Look a code up with `grep` when checking a claim. Checked against the pages below on 2026-12-09.

## [S1] Claude Code, Memory (AGENTS.md)

https://code.claude.com/docs/en/memory

- Claude reads `AGENTS.md` only when there is no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` in the working directory or above it; with one of them present, only the `CLAUDE.md` files load. `~/.claude/CLAUDE.md`, the organization's managed `CLAUDE.md` and `.claude/rules/` do not count for that check.
- Reading `AGENTS.md` directly requires Claude Code v2.1.277 or later.
- Used by: README (init section), `skills/init/SKILL.md` step 6.

## [S2] Claude Code, Plugins

https://code.claude.com/docs/en/plugins/manifest-reference · https://code.claude.com/docs/en/plugins/components · https://code.claude.com/docs/en/plugins/loading

- Marketplace plugins are copied to `cache/<marketplace>/<plugin>/<version>/`; `${CLAUDE_PLUGIN_ROOT}` points there and changes with every version. A pinned `version` keeps users on the cached copy until the string changes.
- A relative-path plugin in a marketplace added from a local path loads in place, so edits take effect at the next session start or `/reload-plugins` without raising the version. A plugin from a Git-hosted marketplace takes its version from the manifest first.
- `${CLAUDE_PLUGIN_DATA}` resolves to `~/.claude/plugins/data/<id>/`, `<id>` being the plugin id with every character other than a letter, digit, `_` or `-` replaced by `-` (`coding-claude@lyna` -> `coding-claude-lyna`).
- `${CLAUDE_PLUGIN_ROOT}` is substituted in skill, command and agent content (the Markdown body) and in hook commands; it is not in the environment of Bash tool commands. Files Claude reads with the Read tool (references) are not substituted.
- Plugin settings cannot ship permission rules; cloud sessions do not load locally installed plugins: not found on the pages read (the loading page says plugins synced from claude.ai load in cloud sessions). Observed in practice.
- Used by: README (Install, Hooks log path, Known limits), `skills/coding-claude/SKILL.md` (Paths).

## [S3] Claude Code, Hooks and headless runs

https://code.claude.com/docs/en/hooks · https://code.claude.com/docs/en/headless

- "On `PreToolUse`, a timed-out `command`, `http`, or `mcp_tool` hook doesn't block the tool call, except for hooks whose failure blocks the action." Default `command` hook timeout: 600 s.
- `"onFailure": "block"` on a `command` hook makes a failure (cannot start, exit code other than 0 or 2, timeout, invalid output) do what exit code 2 does: on `PreToolUse` it blocks the tool call. No effect on `Stop`, `SubagentStop`, `TaskCompleted`, `TeammateIdle` or async hooks. Requires Claude Code v2.1.295 or later.
- In a `-p` run where no one can answer the prompt, a call that would prompt is denied unless something approves it (for example a PermissionRequest hook); for `"ask"`, Claude reads the reason in the tool result.
- Used by: README (Requirements, Hooks, Known limits), `hooks/hooks.json`.

## [S4] Claude Code, Subagents

https://code.claude.com/docs/en/sub-agents · https://code.claude.com/docs/en/plugins/components

- "For security reasons, plugin subagents don't support the `hooks`, `mcpServers`, or `permissionMode` frontmatter fields. These fields are ignored when loading agents from a plugin." (`initialPrompt` is ignored too.)
- When subagents share a name, the higher-priority location wins: managed settings, `--agents`, `.claude/agents/`, `~/.claude/agents/`, then the plugin's `agents/` (lowest).
- By default a subagent can spawn subagents up to three layers below the main conversation; an agent whose `tools` list leaves out `Agent` cannot. None of this plugin's agents lists `Agent`, so here subagents cannot spawn subagents.
- Used by: `skills/coding-claude/SKILL.md` (opening section), README (Known limits).

## [S5] Claude Code, Worktrees

https://code.claude.com/docs/en/worktrees

- Subagent worktrees branch from the repository's default branch on the remote (`worktree.baseRef` `"fresh"`, the default) unless `worktree.baseRef` is `"head"`; with no remote, or no cached `origin/HEAD`, they fall back to local `HEAD`.
- When the subagent finishes with a clean `git status` and no new commits, Claude Code can remove the worktree right away; with changes it stays until the periodic sweep.
- `.worktreeinclude` (`.gitignore` syntax): files that match and are gitignored are copied into every worktree Claude Code creates with git, subagent worktrees included.
- Used by: README (Known limits), `skills/init/SKILL.md` step 2, `references/build.md`, `references/builder-recovery.md`.

## [S6] Claude desktop app, scheduled tasks

- The app does not start a session from a turn the owner did not type; a scheduled task created from a session in Auto mode is saved in Auto mode. Observed in the app; no public documentation found.
- Used by: README (Unattended runs).

## [S7] Other AI coding tools and AGENTS.md

https://agents.md/

- Other AI tools that bypass the plugin's hooks when they work in the repo: Codex, Gemini (Gemini CLI), Muse.
- agents.md lists "Codex from OpenAI" and "Gemini CLI from Google" among the tools compatible with `AGENTS.md`; Gemini CLI reads it after being configured in `.gemini/settings.json`.
- Used by: README (Quality gate), `skills/init/SKILL.md` (step 3 and the gate section).

## [S8] GitHub Actions billing

https://docs.github.com/en/billing/concepts/product-billing/github-actions

- Standard GitHub-hosted runners are free in public repositories; in private repositories, eligible runner usage draws from the account's monthly included compute usage.
- Used by: `skills/init/SKILL.md` step 5.
